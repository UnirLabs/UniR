//! SODAX-shaped direct-call adapter. The XDR payload is specific to our atomic TESTNET mock.
use crate::{pricing::mul_div, ExecutionConfig, NavBreakdown, SwapRecord, VaultError as E};
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contractclient, contracttype, symbol_short,
    token::TokenClient,
    vec,
    xdr::ToXdr,
    Address, Bytes, Env, IntoVal, U256,
};

#[contractclient(name = "AssetManagerClient")]
#[allow(dead_code)] // Consumed by the generated client, not a Rust implementation.
trait AssetManager {
    fn transfer(
        e: Env,
        from: Address,
        token: Address,
        amount: u128,
        to: Bytes,
        data: Bytes,
    ) -> i128;
}

#[contracttype]
pub struct SwapData {
    pub token_out: Address,
    pub min_amount_out: i128,
    pub price_update: Bytes,
}

/// Only USDC <-> configured constituents. Wide math preserves fractional USD precision.
fn fair_out(
    e: &Env,
    amount: i128,
    price: i64,
    exponent: i32,
    decimals: u32,
    buy: bool,
) -> Result<i128, E> {
    let scale = 7 + exponent - decimals as i32;
    let factor = U256::from_u32(e, 10)
        .checked_pow(scale.unsigned_abs())
        .ok_or(E::Arithmetic)?;
    let mut numerator = U256::from_u128(e, amount as u128);
    let mut denominator = U256::from_u32(e, 1);
    if buy {
        denominator = U256::from_u128(e, price as u128);
    } else {
        numerator = numerator
            .checked_mul(&U256::from_u128(e, price as u128))
            .ok_or(E::Arithmetic)?;
    }
    if (scale >= 0) == buy {
        denominator = denominator.checked_mul(&factor).ok_or(E::Arithmetic)?;
    } else {
        numerator = numerator.checked_mul(&factor).ok_or(E::Arithmetic)?;
    }
    numerator
        .checked_div(&denominator)
        .and_then(|v| v.to_u128())
        .and_then(|v| i128::try_from(v).ok())
        .ok_or(E::Arithmetic)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn swap(
    e: &Env,
    execution: &ExecutionConfig,
    usdc: &Address,
    nav: &NavBreakdown,
    token_in: Address,
    token_out: Address,
    amount_in: i128,
    min_amount_out: i128,
    update: Bytes,
) -> Result<SwapRecord, E> {
    let buy = token_in == *usdc;
    if amount_in <= 0 || min_amount_out <= 0 {
        return Err(E::InvalidAmount);
    }
    if buy == (token_out == *usdc) {
        return Err(E::InvalidSwap);
    }
    let stock = if buy { &token_out } else { &token_in };
    let holding = nav
        .holdings
        .iter()
        .find(|h| h.token == *stock)
        .ok_or(E::InvalidSwap)?;
    let constituent = crate::constituents(e)
        .iter()
        .find(|c| c.token == *stock)
        .ok_or(E::InvalidSwap)?;
    if buy {
        let reserve = mul_div(nav.total_value, execution.reserve_bps as i128, 10_000)?;
        if amount_in > nav.usdc_balance.checked_sub(reserve).ok_or(E::Arithmetic)? {
            return Err(E::ReserveBreached);
        }
    } else if amount_in > holding.balance {
        return Err(E::InsufficientLiquidity);
    }
    let fair = fair_out(
        e,
        amount_in,
        holding.price,
        holding.exponent,
        constituent.decimals,
        buy,
    )?;
    let floor = mul_div(fair, (10_000 - execution.max_slippage_bps) as i128, 10_000)?;
    // Never authorize an input debit for a zero-output quote, even with weak min_out.
    let minimum = min_amount_out.max(floor).max(1);
    let vault = e.current_contract_address();
    let input = TokenClient::new(e, &token_in);
    let output = TokenClient::new(e, &token_out);
    let before_in = input.balance(&vault);
    let before_out = output.balance(&vault);
    e.authorize_as_current_contract(vec![
        e,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: token_in.clone(),
                fn_name: symbol_short!("transfer"),
                args: (vault.clone(), execution.asset_manager.clone(), amount_in).into_val(e),
            },
            sub_invocations: vec![e],
        }),
    ]);
    let data = SwapData {
        token_out: token_out.clone(),
        min_amount_out: minimum,
        price_update: update,
    };
    // Map a failed downstream fill to the vault's stable slippage error; the complete tree rolls back.
    AssetManagerClient::new(e, &execution.asset_manager)
        .try_transfer(
            &vault,
            &token_in,
            &(amount_in as u128),
            &vault.clone().to_xdr(e),
            &data.to_xdr(e),
        )
        .map_err(|_| E::Slippage)?
        .map_err(|_| E::Slippage)?;
    let spent = before_in
        .checked_sub(input.balance(&vault))
        .ok_or(E::Arithmetic)?;
    let received = output
        .balance(&vault)
        .checked_sub(before_out)
        .ok_or(E::Arithmetic)?;
    if spent != amount_in || received < minimum {
        return Err(E::SwapDelta);
    }
    Ok(SwapRecord {
        token_in,
        token_out,
        amount_in,
        amount_out: received,
        ledger: e.ledger().sequence(),
    })
}
