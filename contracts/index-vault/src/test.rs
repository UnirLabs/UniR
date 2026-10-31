extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation, Events, Ledger},
    token::StellarAssetClient,
    vec, IntoVal, Symbol,
};
use unir_mock_pyth_lazer::MockPythLazer;
const UNIT: i128 = 10_000_000;

struct Fixture {
    e: Env,
    admin: Address,
    user: Address,
    usdc: Address,
    stock: Address,
    oracle: Address,
    vault: Address,
}
impl Fixture {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(1000);
        let admin = Address::generate(&e);
        let user = Address::generate(&e);
        let usdc = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let stock = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let oracle = e.register(
            MockPythLazer,
            (admin.clone(), None::<BytesN<33>>, None::<u64>),
        );
        let vault = e.register(
            IndexVault,
            (
                admin.clone(),
                usdc.clone(),
                oracle.clone(),
                vec![&e, (stock.clone(), 922u32, 10000u32)],
                300u64,
                String::from_str(&e, "Index"),
                String::from_str(&e, "IDX"),
            ),
        );
        StellarAssetClient::new(&e, &usdc).mint(&user, &(1000 * UNIT));
        Self {
            e,
            admin,
            user,
            usdc,
            stock,
            oracle,
            vault,
        }
    }
    fn c(&self) -> IndexVaultClient<'_> {
        IndexVaultClient::new(&self.e, &self.vault)
    }
    fn p(&self) -> Bytes {
        payload(&self.e, 1000, 1000, &[(922, 20000000, -5)])
    }
    fn deposit(&self, amount: i128) -> i128 {
        self.c().deposit(&self.user, &amount, &1, &self.p())
    }
}
fn payload(e: &Env, time: u64, feed_time: u64, feeds: &[(u32, i64, i16)]) -> Bytes {
    let mut data = std::vec![];
    data.extend_from_slice(&2479346549u32.to_le_bytes());
    data.extend_from_slice(&(time * 1_000_000).to_le_bytes());
    data.extend_from_slice(&[3, feeds.len() as u8]);
    for (id, price, expo) in feeds {
        data.extend_from_slice(&id.to_le_bytes());
        data.extend_from_slice(&[3, 0]);
        data.extend_from_slice(&price.to_le_bytes());
        data.push(4);
        data.extend_from_slice(&expo.to_le_bytes());
        data.extend_from_slice(&[12, 1]);
        data.extend_from_slice(&(feed_time * 1_000_000).to_le_bytes());
    }
    let mut raw = std::vec![0;71];
    raw[..4].copy_from_slice(&1296547300u32.to_le_bytes());
    raw[69..71].copy_from_slice(&(data.len() as u16).to_le_bytes());
    raw.extend_from_slice(&data);
    Bytes::from_slice(e, &raw)
}
#[test]
fn deposit_mints_and_auth_tree_includes_sac_transfer() {
    let f = Fixture::new();
    let amount = 2 * UNIT;
    let p = f.p();
    assert_eq!(f.c().deposit(&f.user, &amount, &1, &p), amount);
    assert_eq!(
        f.e.auths(),
        std::vec![(
            f.user.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    f.vault.clone(),
                    Symbol::new(&f.e, "deposit"),
                    (&f.user, amount, 1i128, &p).into_val(&f.e)
                )),
                sub_invocations: std::vec![AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        f.usdc.clone(),
                        Symbol::new(&f.e, "transfer"),
                        (&f.user, &f.vault, amount).into_val(&f.e)
                    )),
                    sub_invocations: std::vec![]
                }]
            }
        )]
    );
    use soroban_sdk::Event;
    assert!(f.e.events().all().events().contains(
        &Deposit {
            from: f.user.clone(),
            usdc_amount: amount,
            shares: amount,
            nav: 0,
            price_ts: 1_000_000_000
        }
        .to_xdr(&f.e, &f.vault)
    ));
    assert_eq!(f.c().balance(&f.user), amount);
    assert_eq!(f.c().nav(&p).nav_per_share, UNIT);
    assert_eq!(f.deposit(UNIT), UNIT);
    assert_eq!(f.c().total_supply(), 3 * UNIT);
}
#[test]
fn custody_nav_prices_donations_and_second_deposit() {
    let f = Fixture::new();
    f.deposit(2 * UNIT);
    StellarAssetClient::new(&f.e, &f.stock).mint(&f.vault, &(UNIT / 100)); // $2 stock
    let nav = f.c().nav(&f.p());
    assert_eq!(nav.total_value, 4 * UNIT);
    assert_eq!(nav.holdings.get(0).unwrap().value, 2 * UNIT);
    let expected = UNIT * (2 * UNIT + 1) / (4 * UNIT + 1);
    assert_eq!(f.deposit(UNIT), expected);
    assert_eq!(f.c().total_supply(), 2 * UNIT + expected);
    let changed = payload(&f.e, 1000, 1000, &[(922, 10000000, -5)]);
    assert_eq!(f.c().nav(&changed).total_value, 4 * UNIT);
}
#[test]
fn slippage_negative_and_zero_amount_roll_back() {
    let f = Fixture::new();
    let c = f.c();
    for amount in [0, -1] {
        assert_eq!(
            c.try_deposit(&f.user, &amount, &0, &f.p()),
            Err(Ok(VaultError::InvalidAmount))
        );
    }
    assert_eq!(
        c.try_deposit(&f.user, &UNIT, &(UNIT + 1), &f.p()),
        Err(Ok(VaultError::Slippage))
    );
    assert_eq!(c.total_supply(), 0);
    assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&f.vault), 0);
    f.deposit(UNIT);
    assert_eq!(
        c.try_redeem(&f.user, &UNIT, &(UNIT + 1), &f.p()),
        Err(Ok(VaultError::Slippage))
    );
    assert_eq!(c.balance(&f.user), UNIT);
}
#[test]
fn timestamps_enforced_per_feed_and_payload() {
    let f = Fixture::new();
    let c = f.c();
    let stale = payload(&f.e, 699, 699, &[(922, 1, -5)]);
    assert_eq!(
        c.try_deposit(&f.user, &UNIT, &0, &stale),
        Err(Ok(VaultError::StalePrice))
    );
    let future = payload(&f.e, 1061, 1061, &[(922, 1, -5)]);
    assert_eq!(
        c.try_deposit(&f.user, &UNIT, &0, &future),
        Err(Ok(VaultError::FuturePrice))
    );
    let stale_feed = payload(&f.e, 1000, 699, &[(922, 1, -5)]);
    assert_eq!(c.try_nav(&stale_feed), Err(Ok(VaultError::StalePrice)));
    f.deposit(UNIT);
    let older = payload(&f.e, 999, 999, &[(922, 1, -5)]);
    assert_eq!(
        c.try_deposit(&f.user, &UNIT, &0, &older),
        Err(Ok(VaultError::OlderPrice))
    );
    let older_feed = payload(&f.e, 1001, 999, &[(922, 1, -5)]);
    assert_eq!(c.try_nav(&older_feed), Err(Ok(VaultError::OlderPrice)));
    // A read cannot poison the timestamp high-water mark.
    c.nav(&payload(&f.e, 1001, 1001, &[(922, 1, -5)]));
    assert_eq!(f.deposit(UNIT), UNIT);
}
#[test]
fn rejects_missing_duplicate_zero_negative_and_extreme_prices() {
    let f = Fixture::new();
    let c = f.c();
    assert_eq!(
        c.try_nav(&payload(&f.e, 1000, 1000, &[])),
        Err(Ok(VaultError::MissingFeed))
    );
    assert_eq!(
        c.try_nav(&payload(&f.e, 1000, 1000, &[(922, 1, -5), (922, 2, -5)])),
        Err(Ok(VaultError::DuplicateFeed))
    );
    for (p, exp) in [(0, -5), (-1, -5), (1, 19), (1, -19)] {
        assert_eq!(
            c.try_nav(&payload(&f.e, 1000, 1000, &[(922, p, exp)])),
            Err(Ok(VaultError::InvalidPrice))
        );
    }
    assert_eq!(
        c.try_nav(&Bytes::new(&f.e)),
        Err(Ok(VaultError::OracleVerifyFailed))
    );
}
mod quote_asset {
    use soroban_sdk::{contract, contractimpl, Address, Env};
    #[contract]
    pub struct QuoteAsset;
    #[contractimpl]
    impl QuoteAsset {
        pub fn __constructor(e: Env, decimals: u32) {
            e.storage().instance().set(&0u32, &decimals);
        }
        pub fn decimals(e: Env) -> u32 {
            e.storage().instance().get(&0u32).unwrap()
        }
        pub fn balance(e: Env, _id: Address) -> i128 {
            2 * 10i128.pow(Self::decimals(e))
        }
    }
}
#[test]
fn nav_reads_registered_decimals_from_each_token() {
    let f = Fixture::new();
    let six = f.e.register(quote_asset::QuoteAsset, (6u32,));
    let eighteen = f.e.register(quote_asset::QuoteAsset, (18u32,));
    let basket = vec![&f.e, (six, 922u32, 5000u32), (eighteen, 1314u32, 5000u32)];
    let vault = f.e.register(
        IndexVault,
        (
            f.admin,
            f.usdc,
            f.oracle,
            basket,
            300u64,
            String::from_str(&f.e, "Mixed"),
            String::from_str(&f.e, "MIX"),
        ),
    );
    let p = payload(&f.e, 1000, 1000, &[(922, 12345, -2), (1314, 12345000, -5)]);
    let nav = IndexVaultClient::new(&f.e, &vault).nav(&p);
    assert_eq!(nav.holdings.get(0).unwrap().value, 2_469_000_000);
    assert_eq!(nav.holdings.get(1).unwrap().value, 2_469_000_000);
    assert_eq!(nav.total_value, 4_938_000_000);
}
#[test]
fn mixed_decimals_exponents_and_overflow_math() {
    assert_eq!(pricing::value(2_000_000, 12345, -2, 6), Ok(2_469_000_000));
    assert_eq!(
        pricing::value(2_000_000_000_000_000_000, 12345, -2, 18),
        Ok(2_469_000_000)
    );
    assert_eq!(pricing::value(3, 2, 2, 0), Ok(600 * UNIT));
    assert_eq!(
        pricing::value(i128::MAX, 2, 0, 7),
        Err(VaultError::Arithmetic)
    );
    assert_eq!(pricing::value(1, 1, -18, 18), Ok(0));
    assert_eq!(
        pricing::mul_div(i128::MAX, 2, 1),
        Err(VaultError::Arithmetic)
    );
}
#[test]
fn redeem_usdc_and_in_kind_preserve_assets() {
    let f = Fixture::new();
    f.deposit(2 * UNIT);
    assert_eq!(f.c().redeem(&f.user, &UNIT, &UNIT, &f.p()), UNIT);
    assert_eq!(f.e.auths()[0].0, f.user);
    StellarAssetClient::new(&f.e, &f.stock).mint(&f.vault, &UNIT);
    assert_eq!(
        f.c().try_redeem(&f.user, &UNIT, &0, &f.p()),
        Err(Ok(VaultError::InsufficientLiquidity))
    );
    assert_eq!(f.c().balance(&f.user), UNIT);
    let out = f.c().redeem_in_kind(&f.user, &(UNIT / 2));
    assert_eq!(out.get(0), Some((f.usdc.clone(), UNIT / 2)));
    assert_eq!(out.get(1), Some((f.stock.clone(), UNIT / 2 - 1)));
    f.c().redeem_in_kind(&f.user, &(UNIT / 2));
    assert_eq!(f.c().total_supply(), 0);
    assert_eq!(TokenClient::new(&f.e, &f.stock).balance(&f.vault), 1);
    assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&f.vault), 0);
}
#[test]
fn pause_keeps_in_kind_exit_open() {
    let f = Fixture::new();
    f.deposit(UNIT);
    f.c().pause();
    assert_eq!(f.e.auths()[0].0, f.admin);
    assert_eq!(
        f.c().try_deposit(&f.user, &UNIT, &1, &f.p()),
        Err(Ok(VaultError::Paused))
    );
    assert_eq!(
        f.c().try_redeem(&f.user, &UNIT, &1, &f.p()),
        Err(Ok(VaultError::Paused))
    );
    f.c().redeem_in_kind(&f.user, &UNIT);
    f.c().unpause();
    assert_eq!(f.deposit(UNIT), UNIT);
}
#[test]
fn missing_auth_fails_without_spending() {
    let f = Fixture::new();
    f.e.mock_auths(&[]);
    assert!(f.c().try_deposit(&f.user, &UNIT, &0, &f.p()).is_err());
    assert!(f.c().try_pause().is_err());
    assert!(f.c().try_set_admin(&f.user).is_err());
    assert!(f.c().try_set_oracle(&f.oracle).is_err());
    assert!(f.c().try_set_max_price_age(&10).is_err());
    assert!(f
        .c()
        .try_upgrade(&BytesN::from_array(&f.e, &[0; 32]))
        .is_err());
    assert_eq!(f.c().total_supply(), 0);
}
#[test]
fn sep41_transfers_allowances_and_burns() {
    let f = Fixture::new();
    f.deposit(3 * UNIT);
    let receiver = Address::generate(&f.e);
    let spender = Address::generate(&f.e);
    let token = TokenClient::new(&f.e, &f.vault);
    token.transfer(&f.user, &receiver, &UNIT);
    assert_eq!(f.e.auths()[0].0, f.user);
    token.approve(&f.user, &spender, &UNIT, &1000);
    token.transfer_from(&spender, &f.user, &receiver, &(UNIT / 2));
    assert_eq!(f.e.auths()[0].0, spender);
    assert_eq!(token.allowance(&f.user, &spender), UNIT / 2);
    token.burn_from(&spender, &f.user, &(UNIT / 2));
    token.burn(&receiver, &UNIT);
    assert_eq!(f.c().total_supply(), 3 * UNIT / 2);
    assert_eq!(token.decimals(), 7);
    assert_eq!(token.symbol(), String::from_str(&f.e, "IDX"));
}
#[test]
fn admin_config_and_ttl() {
    use soroban_sdk::testutils::storage::Instance;
    let f = Fixture::new();
    assert_eq!(
        f.c().try_set_max_price_age(&0),
        Err(Ok(VaultError::InvalidConfig))
    );
    f.c().set_max_price_age(&60);
    assert_eq!(f.c().config().max_price_age_secs, 60);
    f.c().set_oracle(&f.oracle);
    f.c().set_admin(&f.user);
    assert_eq!(f.c().config().admin, f.user);
    assert!(f.e.as_contract(&f.vault, || f.e.storage().instance().get_ttl()) > 100_000);
}
#[test]
fn donation_inflation_cannot_mint_zero_shares_or_steal_deposit() {
    let f = Fixture::new();
    f.deposit(1);
    StellarAssetClient::new(&f.e, &f.usdc).mint(&f.vault, &(100 * UNIT));
    assert_eq!(
        f.c().try_deposit(&f.user, &1, &0, &f.p()),
        Err(Ok(VaultError::Slippage))
    );
    assert_eq!(f.c().total_supply(), 1);
}
#[test]
fn two_account_donation_attack_is_blocked_and_virtual_share_is_reserved() {
    let f = Fixture::new();
    let victim = Address::generate(&f.e);
    f.deposit(2);
    // The review counterexample previously stole 16.66 USDC from the victim.
    TokenClient::new(&f.e, &f.usdc).transfer(&f.user, &f.vault, &(150 * UNIT));
    StellarAssetClient::new(&f.e, &f.usdc).mint(&victim, &(100 * UNIT));
    assert_eq!(
        f.c().try_deposit(&victim, &(100 * UNIT), &1, &f.p()),
        Err(Ok(VaultError::Slippage))
    );
    assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&victim), 100 * UNIT);
    let before = TokenClient::new(&f.e, &f.usdc).balance(&f.vault);
    let paid = f.c().redeem_in_kind(&f.user, &2).get(0).unwrap().1;
    assert_eq!(paid, (before + 1) * 2 / 3);
    assert!(paid < 150 * UNIT + 2);
}
#[test]
fn unauthenticated_redemption_cannot_burn_shares() {
    let f = Fixture::new();
    f.deposit(UNIT);
    f.e.mock_auths(&[]);
    assert!(f.c().try_redeem(&f.user, &UNIT, &0, &f.p()).is_err());
    assert!(f.c().try_redeem_in_kind(&f.user, &UNIT).is_err());
    assert_eq!(f.c().balance(&f.user), UNIT);
    assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&f.vault), UNIT);
}
#[test]
fn invalid_redeem_amounts_and_overflow_do_not_change_balances() {
    let f = Fixture::new();
    f.deposit(UNIT);
    for amount in [0, -1] {
        assert_eq!(
            f.c().try_redeem(&f.user, &amount, &0, &f.p()),
            Err(Ok(VaultError::InvalidAmount))
        );
        assert_eq!(
            f.c().try_redeem_in_kind(&f.user, &amount),
            Err(Ok(VaultError::InvalidAmount))
        );
    }
    assert_eq!(
        f.c().try_redeem_in_kind(&f.user, &(UNIT + 1)),
        Err(Ok(VaultError::InsufficientShares))
    );
    assert_eq!(
        f.c().try_deposit(&f.user, &i128::MAX, &0, &f.p()),
        Err(Ok(VaultError::Arithmetic))
    );
    assert_eq!(f.c().balance(&f.user), UNIT);
}
#[test]
fn missing_price_properties_and_envelope_corruption_are_rejected() {
    let f = Fixture::new();
    // Remove feedUpdateTimestamp property, preserving envelope framing.
    let mut raw = f.p().to_alloc_vec();
    raw[89] = 2; // payload feed property count (71+14+4)
    raw.truncate(raw.len() - 10);
    let len = (raw.len() - 71) as u16;
    raw[69..71].copy_from_slice(&len.to_le_bytes());
    assert_eq!(
        f.c().try_nav(&Bytes::from_slice(&f.e, &raw)),
        Err(Ok(VaultError::InvalidPrice))
    );
    let mut bad = f.p();
    bad.set(71, 0);
    assert_eq!(f.c().try_nav(&bad), Err(Ok(VaultError::OracleVerifyFailed)));
}
#[test]
fn invalid_constructor_config() {
    let f = Fixture::new();
    for entries in [
        vec![&f.e],
        vec![&f.e, (f.stock.clone(), 922, 9999)],
        vec![&f.e, (f.usdc.clone(), 922, 10000)],
        vec![
            &f.e,
            (f.stock.clone(), 922, 5000),
            (f.stock.clone(), 923, 5000),
        ],
    ] {
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            f.e.register(
                IndexVault,
                (
                    f.admin.clone(),
                    f.usdc.clone(),
                    f.oracle.clone(),
                    entries,
                    300u64,
                    String::from_str(&f.e, "X"),
                    String::from_str(&f.e, "X"),
                ),
            )
        }));
        assert!(result.is_err());
    }
}
