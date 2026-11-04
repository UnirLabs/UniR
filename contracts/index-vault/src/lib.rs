#![no_std]
//! Testnet index vault; shares represent actual custody balances, not target weights.
use soroban_sdk::{
    contract, contractimpl, token::TokenClient, Address, Bytes, BytesN, Env, MuxedAddress, String,
    Vec,
};
use stellar_tokens::fungible::{burnable::FungibleBurnable, Base, FungibleToken};
#[cfg(test)]
mod execution_test;
mod pricing;
mod sodax;
#[cfg(test)]
mod test;
mod types;
use pricing::{add, mul_div, price_basket};
use types::DataKey;
pub use types::*;

fn touch(e: &Env) {
    e.storage().instance().extend_ttl(100_000, 500_000);
}
fn config(e: &Env) -> Config {
    touch(e);
    e.storage().instance().get(&DataKey::Config).unwrap()
}
fn constituents(e: &Env) -> Vec<Constituent> {
    e.storage().instance().get(&DataKey::Constituents).unwrap()
}
fn save_config(e: &Env, cfg: Config) {
    e.storage().instance().set(&DataKey::Config, &cfg);
    ConfigChanged { config: cfg }.publish(e);
}
fn admin(e: &Env) -> Config {
    let cfg = config(e);
    cfg.admin.require_auth();
    cfg
}
// The entry point already required auth. Base::burn would authorize the same frame twice.
fn burn_authenticated(e: &Env, from: &Address, amount: i128) {
    Base::update(e, Some(from), None, amount);
    stellar_tokens::fungible::burnable::emit_burn(e, from, amount);
}
fn check_shares(e: &Env, from: &Address, shares: i128) -> Result<(), VaultError> {
    if shares <= 0 {
        return Err(VaultError::InvalidAmount);
    }
    if shares > Base::balance(e, from) {
        return Err(VaultError::InsufficientShares);
    }
    Ok(())
}

#[contract]
pub struct IndexVault;
#[contractimpl]
impl IndexVault {
    #[allow(clippy::too_many_arguments)]
    pub fn __constructor(
        e: Env,
        admin: Address,
        usdc: Address,
        oracle: Address,
        constituents: Vec<(Address, u32, u32)>,
        max_price_age_secs: u64,
        name: String,
        symbol: String,
    ) -> Result<(), VaultError> {
        if constituents.is_empty()
            || constituents.len() > 10
            || max_price_age_secs == 0
            || max_price_age_secs > 86400
            || TokenClient::new(&e, &usdc).decimals() != 7
        {
            return Err(VaultError::InvalidConfig);
        }
        let mut entries: Vec<Constituent> = Vec::new(&e);
        let mut weights = 0u32;
        for (token, feed_id, weight_bps) in constituents.iter() {
            if token == usdc
                || token == e.current_contract_address()
                || feed_id == 0
                || weight_bps == 0
                || weight_bps > 10_000
            {
                return Err(VaultError::InvalidConfig);
            }
            for prev in entries.iter() {
                if prev.token == token || prev.feed_id == feed_id {
                    return Err(VaultError::InvalidConfig);
                }
            }
            let decimals = TokenClient::new(&e, &token).decimals();
            if decimals > 18 {
                return Err(VaultError::InvalidConfig);
            }
            weights += weight_bps;
            entries.push_back(Constituent {
                token,
                feed_id,
                weight_bps,
                decimals,
            });
        }
        if weights != 10_000 {
            return Err(VaultError::InvalidConfig);
        }
        e.storage().instance().set(
            &DataKey::Config,
            &Config {
                admin,
                usdc,
                oracle,
                max_price_age_secs,
                paused: false,
            },
        );
        e.storage().instance().set(&DataKey::Constituents, &entries);
        Base::set_metadata(&e, 7, name, symbol);
        touch(&e);
        Ok(())
    }

    pub fn deposit(
        e: Env,
        from: Address,
        usdc_amount: i128,
        min_shares: i128,
        price_update: Bytes,
    ) -> Result<i128, VaultError> {
        from.require_auth();
        let cfg = config(&e);
        if cfg.paused {
            return Err(VaultError::Paused);
        }
        if usdc_amount <= 0 || min_shares < 0 {
            return Err(VaultError::InvalidAmount);
        }
        let nav = price_basket(&e, &cfg, &constituents(&e), &price_update, true)?;
        let shares = mul_div(
            usdc_amount,
            add(nav.total_supply, 1)?,
            add(nav.total_value, 1)?,
        )?;
        // Reject >1bp rounding loss even when a caller supplies a weak min_shares.
        let numerator = usdc_amount
            .checked_mul(add(nav.total_supply, 1)?)
            .ok_or(VaultError::Arithmetic)?;
        let remainder = numerator % add(nav.total_value, 1)?;
        if shares == 0 || shares < min_shares || remainder > numerator / 10_000 {
            return Err(VaultError::Slippage);
        }
        TokenClient::new(&e, &cfg.usdc).transfer(&from, e.current_contract_address(), &usdc_amount);
        Base::mint(&e, &from, shares);
        Deposit {
            from,
            usdc_amount,
            shares,
            nav: nav.total_value,
            price_ts: nav.price_timestamp_us,
        }
        .publish(&e);
        Ok(shares)
    }

    pub fn redeem(
        e: Env,
        from: Address,
        shares: i128,
        min_usdc: i128,
        price_update: Bytes,
    ) -> Result<i128, VaultError> {
        from.require_auth();
        let cfg = config(&e);
        if cfg.paused {
            return Err(VaultError::Paused);
        }
        check_shares(&e, &from, shares)?;
        if min_usdc < 0 {
            return Err(VaultError::InvalidAmount);
        }
        let nav = price_basket(&e, &cfg, &constituents(&e), &price_update, true)?;
        let usdc_amount = mul_div(shares, add(nav.total_value, 1)?, add(nav.total_supply, 1)?)?;
        if usdc_amount == 0 || usdc_amount < min_usdc {
            return Err(VaultError::Slippage);
        }
        if usdc_amount > nav.usdc_balance {
            return Err(VaultError::InsufficientLiquidity);
        }
        burn_authenticated(&e, &from, shares);
        TokenClient::new(&e, &cfg.usdc).transfer(
            &e.current_contract_address(),
            &from,
            &usdc_amount,
        );
        Redeem {
            from,
            usdc_amount,
            shares,
            nav: nav.total_value,
            price_ts: nav.price_timestamp_us,
        }
        .publish(&e);
        Ok(usdc_amount)
    }

    /// Explicit fallback, not an automatic switch: callers must opt into receiving basket tokens.
    /// Recipient trustlines are required for classic SAC assets; failure rolls back the whole call.
    pub fn redeem_in_kind(
        e: Env,
        from: Address,
        shares: i128,
    ) -> Result<Vec<(Address, i128)>, VaultError> {
        from.require_auth();
        let cfg = config(&e);
        check_shares(&e, &from, shares)?;
        let supply = Base::total_supply(&e);
        let mut assets = Vec::new(&e);
        assets.push_back(cfg.usdc.clone());
        for item in constituents(&e).iter() {
            assets.push_back(item.token);
        }
        let mut payouts = Vec::new(&e);
        for token in assets.iter() {
            let balance = TokenClient::new(&e, &token).balance(&e.current_contract_address());
            // Keep the same virtual share / virtual USDC unit as mint and USDC redeem.
            // Never sweep its residual assets, even when the last real holder exits.
            let accounted = if token == cfg.usdc {
                add(balance, 1)?
            } else {
                balance
            };
            let amount = mul_div(accounted, shares, add(supply, 1)?)?;
            payouts.push_back((token, amount));
        }
        burn_authenticated(&e, &from, shares);
        for (token, amount) in payouts.iter() {
            if amount > 0 {
                TokenClient::new(&e, &token).transfer(
                    &e.current_contract_address(),
                    &from,
                    &amount,
                );
            }
        }
        RedeemInKind {
            from,
            shares,
            payouts: payouts.clone(),
        }
        .publish(&e);
        Ok(payouts)
    }

    /// Separate storage preserves the week-1 Config ABI on upgrade.
    pub fn set_execution(e: Env, execution: ExecutionConfig) -> Result<(), VaultError> {
        admin(&e);
        if execution.reserve_bps > 10_000
            || execution.max_slippage_bps > 500
            || execution.asset_manager == e.current_contract_address()
            || execution.keeper == e.current_contract_address()
        {
            return Err(VaultError::InvalidConfig);
        }
        e.storage().instance().set(&DataKey::Execution, &execution);
        ExecutionConfigured { execution }.publish(&e);
        Ok(())
    }

    pub fn execution_config(e: Env) -> Option<ExecutionConfig> {
        touch(&e);
        e.storage().instance().get(&DataKey::Execution)
    }

    /// Persistent receipts are never removed. Archived entries must be restored,
    /// never treated as absent or migrated to temporary storage (replay protection).
    pub fn swap_record(e: Env, intent_id: BytesN<32>) -> Option<SwapRecord> {
        touch(&e);
        let key = DataKey::Swap(intent_id);
        let record = e.storage().persistent().get(&key);
        if record.is_some() {
            e.storage().persistent().extend_ttl(&key, 100_000, 500_000);
        }
        record
    }

    #[allow(clippy::too_many_arguments)]
    pub fn execute_swap(
        e: Env,
        intent_id: BytesN<32>,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
        min_amount_out: i128,
        price_update: Bytes,
    ) -> Result<i128, VaultError> {
        let cfg = config(&e);
        let execution: ExecutionConfig = e
            .storage()
            .instance()
            .get(&DataKey::Execution)
            .ok_or(VaultError::ExecutionNotConfigured)?;
        execution.keeper.require_auth();
        if cfg.paused {
            return Err(VaultError::Paused);
        }
        let key = DataKey::Swap(intent_id.clone());
        if e.storage().persistent().has(&key) {
            return Err(VaultError::IntentExecuted);
        }
        let nav = price_basket(&e, &cfg, &constituents(&e), &price_update, false)?;
        let record = sodax::swap(
            &e,
            &execution,
            &cfg.usdc,
            &nav,
            token_in,
            token_out,
            amount_in,
            min_amount_out,
            price_update,
        )?;
        e.storage().persistent().set(&key, &record);
        e.storage().persistent().extend_ttl(&key, 100_000, 500_000);
        SwapExecuted {
            intent_id,
            token_in: record.token_in,
            token_out: record.token_out,
            amount_in,
            amount_out: record.amount_out,
            nav: nav.total_value,
        }
        .publish(&e);
        Ok(record.amount_out)
    }

    /// Simulate this view via RPC; it does not advance accepted oracle timestamps.
    pub fn nav(e: Env, price_update: Bytes) -> Result<NavBreakdown, VaultError> {
        price_basket(&e, &config(&e), &constituents(&e), &price_update, false)
    }
    pub fn config(e: Env) -> Config {
        config(&e)
    }
    pub fn constituents(e: Env) -> Vec<Constituent> {
        touch(&e);
        constituents(&e)
    }
    pub fn set_oracle(e: Env, oracle: Address) {
        let mut cfg = admin(&e);
        cfg.oracle = oracle;
        e.storage().instance().remove(&DataKey::LastPriceTs);
        e.storage().instance().remove(&DataKey::LastFeedTs);
        save_config(&e, cfg);
    }
    pub fn set_max_price_age(e: Env, max_price_age_secs: u64) -> Result<(), VaultError> {
        let mut cfg = admin(&e);
        if max_price_age_secs == 0 || max_price_age_secs > 86400 {
            return Err(VaultError::InvalidConfig);
        }
        cfg.max_price_age_secs = max_price_age_secs;
        save_config(&e, cfg);
        Ok(())
    }
    pub fn pause(e: Env) {
        let mut cfg = admin(&e);
        cfg.paused = true;
        save_config(&e, cfg);
    }
    pub fn unpause(e: Env) {
        let mut cfg = admin(&e);
        cfg.paused = false;
        save_config(&e, cfg);
    }
    pub fn set_admin(e: Env, new_admin: Address) {
        let mut cfg = admin(&e);
        cfg.admin = new_admin;
        save_config(&e, cfg);
    }
    pub fn upgrade(e: Env, new_wasm_hash: BytesN<32>) {
        admin(&e);
        e.deployer().update_current_contract_wasm(new_wasm_hash);
    }
}

// Override defaults only to extend instance TTL on every entry point. OZ owns balances/allowances.
#[contractimpl(contracttrait)]
impl FungibleToken for IndexVault {
    type ContractType = Base;
    fn total_supply(e: &Env) -> i128 {
        touch(e);
        Base::total_supply(e)
    }
    fn balance(e: &Env, account: Address) -> i128 {
        touch(e);
        Base::balance(e, &account)
    }
    fn allowance(e: &Env, owner: Address, spender: Address) -> i128 {
        touch(e);
        Base::allowance(e, &owner, &spender)
    }
    fn transfer(e: &Env, from: Address, to: MuxedAddress, amount: i128) {
        touch(e);
        Base::transfer(e, &from, &to, amount);
    }
    fn transfer_from(e: &Env, spender: Address, from: Address, to: Address, amount: i128) {
        touch(e);
        Base::transfer_from(e, &spender, &from, &to, amount);
    }
    fn approve(e: &Env, owner: Address, spender: Address, amount: i128, live_until_ledger: u32) {
        touch(e);
        Base::approve(e, &owner, &spender, amount, live_until_ledger);
    }
    fn decimals(e: &Env) -> u32 {
        touch(e);
        Base::decimals(e)
    }
    fn name(e: &Env) -> String {
        touch(e);
        Base::name(e)
    }
    fn symbol(e: &Env) -> String {
        touch(e);
        Base::symbol(e)
    }
}
// SEP-41 burn does not redeem assets. Redemption uses the explicit methods above.
#[contractimpl(contracttrait)]
impl FungibleBurnable for IndexVault {
    fn burn(e: &Env, from: Address, amount: i128) {
        touch(e);
        Base::burn(e, &from, amount);
    }
    fn burn_from(e: &Env, spender: Address, from: Address, amount: i128) {
        touch(e);
        Base::burn_from(e, &spender, &from, amount);
    }
}
