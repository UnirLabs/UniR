#![no_std]
//! TESTNET ONLY. Atomic, inventory-backed SODAX-shaped mock, not a bridge or production AM.
//! Only `transfer(from, token, amount: u128, to: Bytes, data: Bytes)` mirrors SODAX.
//! `to = XDR(Address)` and `data = XDR(SwapData)` are mock-defined, not SODAX wire formats.
//! Mock Pyth does not authenticate prices. Never use this contract with real funds.

use pyth_lazer_stellar_sdk::{PythLazerClient, Update};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient,
    xdr::FromXdr, Address, Bytes, BytesN, Env, Map, U256,
};

pub const DEFAULT_FEE_BPS: u32 = 0;
const BPS: u32 = 10_000;
const MAX_MARKETS: u32 = 16;
const MAX_UPDATE_BYTES: u32 = 4096;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum SodaxError {
    NotInitialized = 1,
    InvalidConfig = 2,
    InvalidAmount = 3,
    UnregisteredMarket = 4,
    InvalidMarket = 5,
    /// Empty/oversized input or a valid ScVal of the wrong type. Malformed XDR
    /// itself is rejected atomically by the host's FromXdr decoder.
    InvalidXdr = 6,
    OracleVerifyFailed = 7,
    StalePrice = 8,
    FuturePrice = 9,
    MissingFeed = 10,
    DuplicateFeed = 11,
    InvalidPrice = 12,
    Arithmetic = 13,
    Slippage = 14,
    InsufficientInventory = 15,
    InvalidSwap = 16,
}
use SodaxError as E;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Market {
    /// Zero is reserved for explicitly registered, seven-decimal mock USDC at $1.
    pub feed_id: u32,
    pub decimals: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SwapData {
    pub token_out: Address,
    pub min_amount_out: i128,
    pub price_update: Bytes,
}

#[contracttype]
#[derive(Clone)]
struct Config {
    admin: Address,
    oracle: Address,
    max_price_age_secs: u64,
    fee_bps: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Config,
    Markets,
    Sequence,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct IntentFilled {
    #[topic]
    pub id: u64,
    pub from: Address,
    pub token_in: Address,
    pub token_out: Address,
    pub amount_in: i128,
    pub amount_out: i128,
}

fn touch(e: &Env) {
    e.storage().instance().extend_ttl(100_000, 500_000);
}
fn config(e: &Env) -> Result<Config, E> {
    e.storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(E::NotInitialized)
}
fn markets(e: &Env) -> Map<Address, Market> {
    e.storage()
        .instance()
        .get(&DataKey::Markets)
        .unwrap_or(Map::new(e))
}
fn amount_i128(amount: u128) -> Result<i128, E> {
    let amount = i128::try_from(amount).map_err(|_| E::InvalidAmount)?;
    if amount <= 0 {
        return Err(E::InvalidAmount);
    }
    Ok(amount)
}
fn freshness(e: &Env, timestamp: u64, max_age: u64) -> Result<(), E> {
    let now = e
        .ledger()
        .timestamp()
        .checked_mul(1_000_000)
        .ok_or(E::Arithmetic)?;
    let age = max_age.checked_mul(1_000_000).ok_or(E::Arithmetic)?;
    if timestamp > now.saturating_add(60_000_000) {
        return Err(E::FuturePrice);
    }
    if now.saturating_sub(timestamp) > age {
        return Err(E::StalePrice);
    }
    Ok(())
}
fn price(e: &Env, cfg: &Config, market: &Market, update: &Update) -> Result<(u64, i32), E> {
    if market.feed_id == 0 {
        return Ok((1, 0));
    }
    let mut matches = update.feeds.iter().filter(|f| f.feed_id == market.feed_id);
    let feed = matches.next().ok_or(E::MissingFeed)?;
    if matches.next().is_some() {
        return Err(E::DuplicateFeed);
    }
    let price = feed.price.ok_or(E::InvalidPrice)?;
    let exponent = i32::from(feed.exponent.ok_or(E::InvalidPrice)?);
    let timestamp = feed.feed_update_timestamp.ok_or(E::InvalidPrice)?;
    if price <= 0 || !(-18..=18).contains(&exponent) || timestamp > update.timestamp {
        return Err(E::InvalidPrice);
    }
    freshness(e, timestamp, cfg.max_price_age_secs)?;
    Ok((price as u64, exponent))
}

/// One final floor, with no intermediate rounding to seven-decimal USD:
/// amount * price_in / price_out * 10^(exp_in - dec_in - exp_out + dec_out)
///        * (10_000 - fee_bps) / 10_000.
/// Checked U256 intermediates reject overflow rather than wrap or overpay.
fn quote(
    e: &Env,
    cfg: &Config,
    token_in: &Address,
    token_out: &Address,
    amount: u128,
    update: &Bytes,
) -> Result<i128, E> {
    amount_i128(amount)?;
    if token_in == token_out {
        return Err(E::InvalidSwap);
    }
    let entries = markets(e);
    let input = entries.get(token_in.clone()).ok_or(E::UnregisteredMarket)?;
    let output = entries
        .get(token_out.clone())
        .ok_or(E::UnregisteredMarket)?;
    if update.len() > MAX_UPDATE_BYTES {
        return Err(E::InvalidPrice);
    }
    let update = PythLazerClient::new(e, &cfg.oracle)
        .verify_update(update)
        .map_err(|_| E::OracleVerifyFailed)?;
    freshness(e, update.timestamp, cfg.max_price_age_secs)?;
    let (price_in, exp_in) = price(e, cfg, &input, &update)?;
    let (price_out, exp_out) = price(e, cfg, &output, &update)?;
    let scale = exp_in - input.decimals as i32 - exp_out + output.decimals as i32;
    let factor = U256::from_u32(e, 10)
        .checked_pow(scale.unsigned_abs())
        .ok_or(E::Arithmetic)?;
    let mut numerator = U256::from_u128(e, amount)
        .checked_mul(&U256::from_u128(e, price_in as u128))
        .and_then(|v| v.checked_mul(&U256::from_u32(e, BPS - cfg.fee_bps)))
        .ok_or(E::Arithmetic)?;
    let mut denominator = U256::from_u128(e, price_out as u128)
        .checked_mul(&U256::from_u32(e, BPS))
        .ok_or(E::Arithmetic)?;
    if scale >= 0 {
        numerator = numerator.checked_mul(&factor).ok_or(E::Arithmetic)?;
    } else {
        denominator = denominator.checked_mul(&factor).ok_or(E::Arithmetic)?;
    }
    let out = numerator
        .checked_div(&denominator)
        .and_then(|v| v.to_u128())
        .and_then(|v| i128::try_from(v).ok())
        .ok_or(E::Arithmetic)?;
    if out == 0 {
        return Err(E::InvalidAmount);
    }
    Ok(out)
}

#[contract]
pub struct MockSodax;

#[contractimpl]
impl MockSodax {
    /// Pass DEFAULT_FEE_BPS (0) for the week-2 deployment.
    pub fn __constructor(
        e: Env,
        admin: Address,
        oracle: Address,
        max_price_age_secs: u64,
        fee_bps: u32,
    ) -> Result<(), SodaxError> {
        if fee_bps > BPS
            || max_price_age_secs == 0
            || max_price_age_secs > u64::MAX / 1_000_000
            || oracle == e.current_contract_address()
        {
            return Err(E::InvalidConfig);
        }
        e.storage().instance().set(
            &DataKey::Config,
            &Config {
                admin,
                oracle,
                max_price_age_secs,
                fee_bps,
            },
        );
        e.storage().instance().set(&DataKey::Sequence, &0u64);
        touch(&e);
        Ok(())
    }

    /// Allowlist only. Never infer a $1 price for an unknown token.
    pub fn set_market(
        e: Env,
        token: Address,
        feed_id: u32,
        decimals: u32,
    ) -> Result<(), SodaxError> {
        config(&e)?.admin.require_auth();
        if decimals > 18 || (feed_id == 0 && decimals != 7) || token == e.current_contract_address()
        {
            return Err(E::InvalidMarket);
        }
        let mut entries = markets(&e);
        if (!entries.contains_key(token.clone()) && entries.len() >= MAX_MARKETS)
            || entries
                .iter()
                .any(|(other, market)| other != token && market.feed_id == feed_id)
            || TokenClient::new(&e, &token).decimals() != decimals
        {
            return Err(E::InvalidMarket);
        }
        entries.set(token, Market { feed_id, decimals });
        e.storage().instance().set(&DataKey::Markets, &entries);
        touch(&e);
        Ok(())
    }

    pub fn set_fee_bps(e: Env, fee_bps: u32) -> Result<(), SodaxError> {
        let mut cfg = config(&e)?;
        cfg.admin.require_auth();
        if fee_bps > BPS {
            return Err(E::InvalidConfig);
        }
        cfg.fee_bps = fee_bps;
        e.storage().instance().set(&DataKey::Config, &cfg);
        touch(&e);
        Ok(())
    }

    pub fn transfer(
        e: Env,
        from: Address,
        token: Address,
        amount: u128,
        to: Bytes,
        data: Bytes,
    ) -> Result<i128, SodaxError> {
        from.require_auth();
        let cfg = config(&e)?;
        let amount_in = amount_i128(amount)?;
        // Bound user-controlled XDR before decoding the embedded oracle payload.
        if to.is_empty() || data.is_empty() || to.len() > 64 || data.len() > MAX_UPDATE_BYTES + 512
        {
            return Err(E::InvalidXdr);
        }
        let recipient = Address::from_xdr(&e, &to).map_err(|_| E::InvalidXdr)?;
        let swap = SwapData::from_xdr(&e, &data).map_err(|_| E::InvalidXdr)?;
        if swap.min_amount_out <= 0 {
            return Err(E::InvalidAmount);
        }
        let manager = e.current_contract_address();
        if from == manager || recipient == manager {
            return Err(E::InvalidSwap);
        }
        let amount_out = quote(
            &e,
            &cfg,
            &token,
            &swap.token_out,
            amount,
            &swap.price_update,
        )?;
        if amount_out < swap.min_amount_out {
            return Err(E::Slippage);
        }
        let output = TokenClient::new(&e, &swap.token_out);
        if output.balance(&manager) < amount_out {
            return Err(E::InsufficientInventory);
        }
        let id: u64 = e
            .storage()
            .instance()
            .get(&DataKey::Sequence)
            .ok_or(E::NotInitialized)?;
        let id = id.checked_add(1).ok_or(E::Arithmetic)?;
        // A contract caller directly authorizes `from` above, but must explicitly
        // authorize this nested SAC transfer via authorize_as_current_contract.
        TokenClient::new(&e, &token).transfer(&from, &manager, &amount_in);
        // The manager's direct SAC call automatically authorizes its inventory payout.
        output.transfer(&manager, &recipient, &amount_out);
        e.storage().instance().set(&DataKey::Sequence, &id);
        IntentFilled {
            id,
            from,
            token_in: token,
            token_out: swap.token_out,
            amount_in,
            amount_out,
        }
        .publish(&e);
        touch(&e);
        Ok(amount_out)
    }

    pub fn quote(
        e: Env,
        token_in: Address,
        token_out: Address,
        amount: u128,
        price_update: Bytes,
    ) -> Result<i128, SodaxError> {
        touch(&e);
        quote(
            &e,
            &config(&e)?,
            &token_in,
            &token_out,
            amount,
            &price_update,
        )
    }

    pub fn inventory(e: Env, token: Address) -> Result<i128, SodaxError> {
        if !markets(&e).contains_key(token.clone()) {
            return Err(E::UnregisteredMarket);
        }
        touch(&e);
        Ok(TokenClient::new(&e, &token).balance(&e.current_contract_address()))
    }

    pub fn markets(e: Env) -> Map<Address, Market> {
        touch(&e);
        markets(&e)
    }

    pub fn withdraw(e: Env, token: Address, to: Address, amount: i128) -> Result<(), SodaxError> {
        config(&e)?.admin.require_auth();
        if amount <= 0 {
            return Err(E::InvalidAmount);
        }
        if !markets(&e).contains_key(token.clone()) {
            return Err(E::UnregisteredMarket);
        }
        let manager = e.current_contract_address();
        let client = TokenClient::new(&e, &token);
        if client.balance(&manager) < amount {
            return Err(E::InsufficientInventory);
        }
        client.transfer(&manager, &to, &amount);
        touch(&e);
        Ok(())
    }

    pub fn upgrade(e: Env, new_wasm_hash: BytesN<32>) -> Result<(), SodaxError> {
        config(&e)?.admin.require_auth();
        touch(&e);
        e.deployer().update_current_contract_wasm(new_wasm_hash);
        Ok(())
    }
}

#[cfg(test)]
mod test;
