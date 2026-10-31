use crate::{types::DataKey, Config, Constituent, Holding, NavBreakdown, VaultError as E};
use pyth_lazer_stellar_sdk::PythLazerClient;
use soroban_sdk::{token::TokenClient, Bytes, Env, Map, Vec};
use stellar_tokens::fungible::Base;

pub(crate) fn add(a: i128, b: i128) -> Result<i128, E> {
    a.checked_add(b).ok_or(E::Arithmetic)
}
pub(crate) fn mul_div(a: i128, b: i128, denominator: i128) -> Result<i128, E> {
    a.checked_mul(b)
        .and_then(|v| v.checked_div(denominator))
        .ok_or(E::Arithmetic)
}
/// Amounts are USDC stroops (7 decimals); constituent amounts use registered token decimals.
pub(crate) fn value(balance: i128, price: i64, exponent: i32, decimals: u32) -> Result<i128, E> {
    if balance < 0 || price <= 0 || !(-18..=18).contains(&exponent) {
        return Err(E::InvalidPrice);
    }
    let scale = 7 + exponent - decimals as i32;
    let product = balance.checked_mul(price as i128).ok_or(E::Arithmetic)?;
    let factor = 10i128
        .checked_pow(scale.unsigned_abs())
        .ok_or(E::Arithmetic)?;
    if scale >= 0 {
        product.checked_mul(factor).ok_or(E::Arithmetic)
    } else {
        Ok(product / factor)
    }
}
fn freshness(e: &Env, timestamp_us: u64, max_age: u64) -> Result<(), E> {
    let now = e
        .ledger()
        .timestamp()
        .checked_mul(1_000_000)
        .ok_or(E::Arithmetic)?;
    let age = max_age.checked_mul(1_000_000).ok_or(E::Arithmetic)?;
    if timestamp_us > now.saturating_add(60_000_000) {
        return Err(E::FuturePrice);
    }
    if now.saturating_sub(timestamp_us) > age {
        return Err(E::StalePrice);
    }
    Ok(())
}
pub(crate) fn price_basket(
    e: &Env,
    cfg: &Config,
    constituents: &Vec<Constituent>,
    payload: &Bytes,
    record: bool,
) -> Result<NavBreakdown, E> {
    if payload.len() > 4096 {
        return Err(E::InvalidPrice);
    }
    let update = PythLazerClient::new(e, &cfg.oracle)
        .verify_update(payload)
        .map_err(|_| E::OracleVerifyFailed)?;
    freshness(e, update.timestamp, cfg.max_price_age_secs)?;
    let last: u64 = e
        .storage()
        .instance()
        .get(&DataKey::LastPriceTs)
        .unwrap_or(0);
    if update.timestamp < last {
        return Err(E::OlderPrice);
    }
    let mut feed_times: Map<u32, u64> = e
        .storage()
        .instance()
        .get(&DataKey::LastFeedTs)
        .unwrap_or(Map::new(e));
    let vault = e.current_contract_address();
    let usdc_balance = TokenClient::new(e, &cfg.usdc).balance(&vault);
    if usdc_balance < 0 {
        return Err(E::InvalidAmount);
    }
    let mut total = usdc_balance;
    let mut holdings = Vec::new(e);
    for constituent in constituents.iter() {
        let mut matches = update
            .feeds
            .iter()
            .filter(|f| f.feed_id == constituent.feed_id);
        let feed = matches.next().ok_or(E::MissingFeed)?;
        if matches.next().is_some() {
            return Err(E::DuplicateFeed);
        }
        let price = feed.price.ok_or(E::InvalidPrice)?;
        let exponent = i32::from(feed.exponent.ok_or(E::InvalidPrice)?);
        let timestamp = feed.feed_update_timestamp.ok_or(E::InvalidPrice)?;
        freshness(e, timestamp, cfg.max_price_age_secs)?;
        if timestamp > update.timestamp {
            return Err(E::InvalidPrice);
        }
        if timestamp < feed_times.get(constituent.feed_id).unwrap_or(0) {
            return Err(E::OlderPrice);
        }
        feed_times.set(constituent.feed_id, timestamp);
        let balance = TokenClient::new(e, &constituent.token).balance(&vault);
        let amount = value(balance, price, exponent, constituent.decimals)?;
        total = add(total, amount)?;
        holdings.push_back(Holding {
            token: constituent.token,
            feed_id: constituent.feed_id,
            balance,
            price,
            exponent,
            value: amount,
            timestamp_us: timestamp,
        });
    }
    let supply = Base::total_supply(e);
    let nav_per_share = mul_div(add(total, 1)?, 10_000_000, add(supply, 1)?)?;
    if record {
        e.storage()
            .instance()
            .set(&DataKey::LastPriceTs, &update.timestamp);
        e.storage()
            .instance()
            .set(&DataKey::LastFeedTs, &feed_times);
    }
    Ok(NavBreakdown {
        usdc_balance,
        holdings,
        total_value: total,
        total_supply: supply,
        nav_per_share,
        price_timestamp_us: update.timestamp,
    })
}
