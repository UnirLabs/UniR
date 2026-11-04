//! Strict authorization end-to-end tests: never mock the vault/AM invoker authority.
use soroban_sdk::{
    testutils::{
        Address as _, AuthorizedFunction, AuthorizedInvocation, Events, Ledger, MockAuth,
        MockAuthInvoke,
    },
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, BytesN, Env, Event, IntoVal, String, Symbol, Val, Vec,
};
use unir_index_vault::{
    ExecutionConfig, IndexVault, IndexVaultClient, SwapExecuted, SwapRecord, VaultError,
};
use unir_mock_pyth_lazer::MockPythLazer;
use unir_mock_sodax::{IntentFilled, MockSodax, MockSodaxClient};

const UNIT: i128 = 10_000_000;
const FEEDS: [u32; 4] = [922, 1314, 1435, 1398];
const PRICES: [i128; 4] = [100, 200, 50, 400];
const WEEK1_WASM: &[u8] = include_bytes!("../fixtures/unir_index_vault_week1.wasm");
const WEEK1_HASH: &str = "a24bd3ebc0fe7d4019b859417abc1f10186ccab7a7c017bd7705c6e70b70a447";

#[cfg(feature = "wasm-tests")]
#[allow(clippy::too_many_arguments)]
mod vault_wasm {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/unir_index_vault.wasm");
}
#[cfg(feature = "wasm-tests")]
mod oracle_wasm {
    soroban_sdk::contractimport!(
        file = "../target/wasm32v1-none/release/unir_mock_pyth_lazer.wasm"
    );
}
#[cfg(feature = "wasm-tests")]
mod manager_wasm {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/unir_mock_sodax.wasm");
}

#[derive(Clone, Copy)]
enum Mode {
    Native,
    #[cfg(feature = "wasm-tests")]
    Wasm,
    #[cfg(feature = "wasm-tests")]
    Week1,
}

fn auth(e: &Env, who: &Address, contract: &Address, function: &str, args: Vec<Val>) {
    e.mock_auths(&[MockAuth {
        address: who,
        invoke: &MockAuthInvoke {
            contract,
            fn_name: function,
            args,
            sub_invokes: &[],
        },
    }]);
}

fn assert_root_auth(e: &Env, who: &Address, contract: &Address, function: &str, args: Vec<Val>) {
    assert_eq!(
        e.auths(),
        std::vec![(
            who.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    contract.clone(),
                    Symbol::new(e, function),
                    args
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
}

fn prices(e: &Env, timestamp: u64) -> Bytes {
    let mut raw = std::vec![];
    raw.extend_from_slice(&2_479_346_549u32.to_le_bytes());
    raw.extend_from_slice(&(timestamp * 1_000_000).to_le_bytes());
    raw.extend_from_slice(&[3, 4]);
    for (feed, price) in FEEDS.iter().zip(PRICES) {
        raw.extend_from_slice(&feed.to_le_bytes());
        raw.extend_from_slice(&[3, 0]);
        raw.extend_from_slice(&((price * 100_000) as i64).to_le_bytes());
        raw.push(4);
        raw.extend_from_slice(&(-5i16).to_le_bytes());
        raw.extend_from_slice(&[12, 1]);
        raw.extend_from_slice(&(timestamp * 1_000_000).to_le_bytes());
    }
    let mut envelope = std::vec![0; 71];
    envelope[..4].copy_from_slice(&1_296_547_300u32.to_le_bytes());
    envelope[69..71].copy_from_slice(&(raw.len() as u16).to_le_bytes());
    envelope.extend(raw);
    Bytes::from_slice(e, &envelope)
}

struct Fixture {
    e: Env,
    admin: Address,
    investor: Address,
    keeper: Address,
    usdc: Address,
    basket: Vec<(Address, u32, u32)>,
    vault: Address,
    manager: Address,
}

impl Fixture {
    fn new(mode: Mode) -> Self {
        let e = Env::default();
        e.ledger().set_timestamp(1000);
        e.ledger().set_sequence_number(100);
        let admin = Address::generate(&e);
        let investor = Address::generate(&e);
        let keeper = Address::generate(&e);
        let usdc = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let mut basket = Vec::new(&e);
        for feed in FEEDS {
            basket.push_back((
                e.register_stellar_asset_contract_v2(admin.clone())
                    .address(),
                feed,
                2500u32,
            ));
        }
        let oracle_args = (admin.clone(), None::<BytesN<33>>, None::<u64>);
        let oracle = match mode {
            Mode::Native => e.register(MockPythLazer, oracle_args),
            #[cfg(feature = "wasm-tests")]
            _ => e.register(oracle_wasm::WASM, oracle_args),
        };
        let vault_args = (
            admin.clone(),
            usdc.clone(),
            oracle.clone(),
            basket.clone(),
            300u64,
            String::from_str(&e, "Week-one Index"),
            String::from_str(&e, "uIDX"),
        );
        let vault = match mode {
            Mode::Native => e.register(IndexVault, vault_args),
            #[cfg(feature = "wasm-tests")]
            Mode::Wasm => e.register(vault_wasm::WASM, vault_args),
            #[cfg(feature = "wasm-tests")]
            Mode::Week1 => e.register(WEEK1_WASM, vault_args),
        };
        let manager_args = (admin.clone(), oracle, 300u64, 0u32);
        let manager = match mode {
            Mode::Native => e.register(MockSodax, manager_args),
            #[cfg(feature = "wasm-tests")]
            _ => e.register(manager_wasm::WASM, manager_args),
        };
        let f = Self {
            e,
            admin,
            investor,
            keeper,
            usdc,
            basket,
            vault,
            manager,
        };
        f.market(&f.usdc, 0);
        f.mint(&f.usdc, &f.investor, 2000 * UNIT);
        for (token, feed, _) in f.basket.iter() {
            f.market(&token, feed);
            f.mint(&token, &f.manager, 10 * UNIT);
        }
        f.e.mock_auths(&[]);
        f
    }
    fn c(&self) -> IndexVaultClient<'_> {
        IndexVaultClient::new(&self.e, &self.vault)
    }
    fn p(&self) -> Bytes {
        prices(&self.e, self.e.ledger().timestamp())
    }
    fn id(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.e, &[n; 32])
    }
    fn market(&self, token: &Address, feed: u32) {
        auth(
            &self.e,
            &self.admin,
            &self.manager,
            "set_market",
            (token, feed, 7u32).into_val(&self.e),
        );
        MockSodaxClient::new(&self.e, &self.manager).set_market(token, &feed, &7);
    }
    fn mint(&self, token: &Address, to: &Address, amount: i128) {
        auth(
            &self.e,
            &self.admin,
            token,
            "mint",
            (to, amount).into_val(&self.e),
        );
        StellarAssetClient::new(&self.e, token).mint(to, &amount);
    }
    fn deposit(&self, amount: i128) -> i128 {
        let p = self.p();
        self.e.mock_auths(&[MockAuth {
            address: &self.investor,
            invoke: &MockAuthInvoke {
                contract: &self.vault,
                fn_name: "deposit",
                args: (&self.investor, amount, 1i128, &p).into_val(&self.e),
                sub_invokes: &[MockAuthInvoke {
                    contract: &self.usdc,
                    fn_name: "transfer",
                    args: (&self.investor, &self.vault, amount).into_val(&self.e),
                    sub_invokes: &[],
                }],
            },
        }]);
        self.c().deposit(&self.investor, &amount, &1, &p)
    }
    fn configure(&self) {
        let cfg = ExecutionConfig {
            asset_manager: self.manager.clone(),
            keeper: self.keeper.clone(),
            reserve_bps: 1000,
            max_slippage_bps: 100,
        };
        auth(
            &self.e,
            &self.admin,
            &self.vault,
            "set_execution",
            (&cfg,).into_val(&self.e),
        );
        self.c().set_execution(&cfg);
        assert_eq!(self.c().execution_config(), Some(cfg));
    }
    fn authorize_swap(
        &self,
        id: &BytesN<32>,
        input: &Address,
        output: &Address,
        amount: i128,
        minimum: i128,
        p: &Bytes,
    ) {
        auth(
            &self.e,
            &self.keeper,
            &self.vault,
            "execute_swap",
            (id, input, output, amount, minimum, p).into_val(&self.e),
        );
    }
    fn swap(&self, n: u8, input: &Address, output: &Address, amount: i128, expected: i128) -> i128 {
        let id = self.id(n);
        let p = self.p();
        let nav_before = self.c().nav(&p).total_value;
        self.authorize_swap(&id, input, output, amount, expected, &p);
        let out = self
            .c()
            .execute_swap(&id, input, output, &amount, &expected, &p);
        // No vault/AM auth is mocked: these calls use real direct/nested contract auth.
        assert_root_auth(
            &self.e,
            &self.keeper,
            &self.vault,
            "execute_swap",
            (&id, input, output, amount, expected, &p).into_val(&self.e),
        );
        assert!(self.e.events().all().events().contains(
            &SwapExecuted {
                intent_id: id.clone(),
                token_in: input.clone(),
                token_out: output.clone(),
                amount_in: amount,
                amount_out: out,
                nav: nav_before,
            }
            .to_xdr(&self.e, &self.vault)
        ));
        assert!(self.e.events().all().events().contains(
            &IntentFilled {
                id: n as u64,
                from: self.vault.clone(),
                token_in: input.clone(),
                token_out: output.clone(),
                amount_in: amount,
                amount_out: out,
            }
            .to_xdr(&self.e, &self.manager)
        ));
        assert_eq!(
            self.c().swap_record(&id),
            Some(SwapRecord {
                token_in: input.clone(),
                token_out: output.clone(),
                amount_in: amount,
                amount_out: out,
                ledger: self.e.ledger().sequence(),
            })
        );
        assert_eq!(out, expected);
        out
    }
}

fn lifecycle(mode: Mode) {
    let f = Fixture::new(mode);
    let c = f.c();
    assert_eq!(c.execution_config(), None);
    assert_eq!(f.deposit(1000 * UNIT), 1000 * UNIT);
    f.configure();
    let initial_nav = c.nav(&f.p());
    let first_stock = f.basket.get(0).unwrap().0;
    f.e.mock_auths(&[]);
    assert!(c
        .try_execute_swap(&f.id(1), &f.usdc, &first_stock, &(225 * UNIT), &1, &f.p())
        .is_err());
    assert_eq!(c.swap_record(&f.id(1)), None);
    // Buy four equally weighted $225 legs. The final $100 is the 1000-bps reserve.
    for (i, (stock, _, _)) in f.basket.iter().enumerate() {
        let expected = 225 * UNIT / PRICES[i];
        f.swap((i + 1) as u8, &f.usdc, &stock, 225 * UNIT, expected);
        let nav = c.nav(&f.p());
        assert_eq!(nav.total_value, initial_nav.total_value);
        assert_eq!(nav.total_supply, initial_nav.total_supply);
        assert_eq!(nav.nav_per_share, initial_nav.nav_per_share);
        assert_eq!(TokenClient::new(&f.e, &stock).balance(&f.vault), expected);
    }
    assert_eq!(c.nav(&f.p()).usdc_balance, 100 * UNIT);
    assert_eq!(
        MockSodaxClient::new(&f.e, &f.manager).inventory(&f.usdc),
        900 * UNIT
    );
    f.authorize_swap(&f.id(1), &f.usdc, &first_stock, 225 * UNIT, 1, &f.p());
    assert_eq!(
        c.try_execute_swap(&f.id(1), &f.usdc, &first_stock, &(225 * UNIT), &1, &f.p()),
        Err(Ok(VaultError::IntentExecuted))
    );
    assert_eq!(c.nav(&f.p()).usdc_balance, 100 * UNIT);

    // A $100 sell replenishes cash so a $150 USDC redemption becomes possible.
    auth(
        &f.e,
        &f.investor,
        &f.vault,
        "redeem",
        (&f.investor, 150 * UNIT, 150 * UNIT, f.p()).into_val(&f.e),
    );
    assert_eq!(
        c.try_redeem(&f.investor, &(150 * UNIT), &(150 * UNIT), &f.p()),
        Err(Ok(VaultError::InsufficientLiquidity))
    );
    f.swap(5, &first_stock, &f.usdc, UNIT, 100 * UNIT);
    assert_eq!(c.nav(&f.p()).usdc_balance, 200 * UNIT);
    auth(
        &f.e,
        &f.investor,
        &f.vault,
        "redeem",
        (&f.investor, 150 * UNIT, 150 * UNIT, f.p()).into_val(&f.e),
    );
    assert_eq!(
        c.redeem(&f.investor, &(150 * UNIT), &(150 * UNIT), &f.p()),
        150 * UNIT
    );
    assert_root_auth(
        &f.e,
        &f.investor,
        &f.vault,
        "redeem",
        (&f.investor, 150 * UNIT, 150 * UNIT, f.p()).into_val(&f.e),
    );
    assert_eq!(c.total_supply(), 850 * UNIT);
    assert_eq!(c.nav(&f.p()).total_value, 850 * UNIT);
    assert_eq!(c.nav(&f.p()).usdc_balance, 50 * UNIT);

    auth(
        &f.e,
        &f.investor,
        &f.vault,
        "redeem_in_kind",
        (&f.investor, 850 * UNIT).into_val(&f.e),
    );
    let payouts = c.redeem_in_kind(&f.investor, &(850 * UNIT));
    assert_root_auth(
        &f.e,
        &f.investor,
        &f.vault,
        "redeem_in_kind",
        (&f.investor, 850 * UNIT).into_val(&f.e),
    );
    assert_eq!(payouts.len(), 5);
    assert_eq!(c.total_supply(), 0);
    assert_eq!(c.balance(&f.investor), 0);
    let cash = TokenClient::new(&f.e, &f.usdc);
    assert_eq!(cash.balance(&f.vault), 0);
    assert_eq!(cash.balance(&f.investor), 1200 * UNIT);
    assert_eq!(cash.balance(&f.manager), 800 * UNIT);
    for (stock, _, _) in f.basket.iter() {
        let token = TokenClient::new(&f.e, &stock);
        assert_eq!(token.balance(&f.vault), 1); // Virtual-share residual, not swept.
        assert_eq!(
            token.balance(&f.investor) + token.balance(&f.manager) + token.balance(&f.vault),
            10 * UNIT
        );
    }
    for n in 1..=5 {
        assert!(c.swap_record(&f.id(n)).is_some());
    }
}

#[test]
fn native_deposit_four_buys_sell_and_redeem_lifecycle() {
    lifecycle(Mode::Native);
}

#[cfg(feature = "wasm-tests")]
#[test]
fn compiled_wasm_deposit_four_buys_sell_and_redeem_lifecycle() {
    lifecycle(Mode::Wasm);
}

#[test]
fn deployed_week1_fixture_matches_manifest_sha256() {
    let e = Env::default();
    let actual: std::string::String = e
        .crypto()
        .sha256(&Bytes::from_slice(&e, WEEK1_WASM))
        .to_array()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    // Immutable provenance: the live manifest changes during the approved v2 upgrade.
    let provenance: serde_json::Value =
        serde_json::from_str(include_str!("../fixtures/week1-provenance.json")).unwrap();
    assert_eq!(actual, WEEK1_HASH);
    assert_eq!(provenance["sha256"].as_str(), Some(actual.as_str()));
    assert_eq!(WEEK1_WASM.len(), 27_067);
}

#[cfg(feature = "wasm-tests")]
#[test]
fn deployed_week1_wasm_upgrades_to_distinct_v2_preserving_state_and_authority() {
    use soroban_sdk::{
        testutils::storage::{Instance as _, Persistent as _, Temporary as _},
        vec, Map,
    };
    let f = Fixture::new(Mode::Week1);
    let c = f.c(); // Existing v1 methods intentionally exercised through unchanged v2 ABI.
    assert!(
        c.try_execution_config().is_err(),
        "the pinned v1 must not already expose v2 execution"
    );
    let old_hash = f.e.crypto().sha256(&Bytes::from_slice(&f.e, WEEK1_WASM));
    let new_hash =
        f.e.crypto()
            .sha256(&Bytes::from_slice(&f.e, vault_wasm::WASM));
    assert_ne!(
        old_hash.to_array(),
        new_hash.to_array(),
        "upgrading identical binaries is not a migration test"
    );

    assert_eq!(f.deposit(1000 * UNIT), 1000 * UNIT);
    // Serialize the current event type and match a real v1-emitted event: ABI frozen.
    assert!(f.e.events().all().events().contains(
        &unir_index_vault::Deposit {
            from: f.investor.clone(),
            usdc_amount: 1000 * UNIT,
            shares: 1000 * UNIT,
            nav: 0,
            price_ts: 1_000_000_000,
        }
        .to_xdr(&f.e, &f.vault)
    ));
    let bob = Address::generate(&f.e);
    let spender = Address::generate(&f.e);
    let shares = TokenClient::new(&f.e, &f.vault);
    auth(
        &f.e,
        &f.investor,
        &f.vault,
        "transfer",
        (&f.investor, &bob, 125 * UNIT).into_val(&f.e),
    );
    shares.transfer(&f.investor, &bob, &(125 * UNIT));
    auth(
        &f.e,
        &f.investor,
        &f.vault,
        "approve",
        (&f.investor, &spender, 200 * UNIT, 1000u32).into_val(&f.e),
    );
    shares.approve(&f.investor, &spender, &(200 * UNIT), &1000);
    for (i, (token, _, _)) in f.basket.iter().enumerate() {
        f.mint(&token, &f.vault, (i as i128 + 1) * 10_000); // Existing week-1 stock custody.
    }
    f.e.ledger().set_timestamp(1010);
    f.deposit(10 * UNIT); // Non-default supply/balances and newer investor price high-water marks.
    auth(
        &f.e,
        &f.admin,
        &f.vault,
        "set_max_price_age",
        (600u64,).into_val(&f.e),
    );
    c.set_max_price_age(&600);
    auth(&f.e, &f.admin, &f.vault, "pause", vec![&f.e]);
    c.pause();

    let config = c.config();
    let constituents = c.constituents();
    let nav = c.nav(&f.p());
    let supply = c.total_supply();
    let investor_shares = c.balance(&f.investor);
    let bob_shares = c.balance(&bob);
    let allowance = c.allowance(&f.investor, &spender);
    let metadata = (c.name(), c.symbol(), c.decimals());
    let stored = f.e.as_contract(&f.vault, || {
        (
            f.e.storage().instance().all(),
            f.e.storage().persistent().all(),
            f.e.storage().temporary().all(),
        )
    });
    let ts_key: Vec<Val> = vec![&f.e, Symbol::new(&f.e, "LastPriceTs").into_val(&f.e)];
    let feed_key: Vec<Val> = vec![&f.e, Symbol::new(&f.e, "LastFeedTs").into_val(&f.e)];
    let timestamps = || {
        f.e.as_contract(&f.vault, || {
            (
                f.e.storage().instance().get::<_, u64>(&ts_key).unwrap(),
                f.e.storage()
                    .instance()
                    .get::<_, Map<u32, u64>>(&feed_key)
                    .unwrap(),
            )
        })
    };
    let watermark = timestamps();
    assert_eq!(watermark.0, 1_010_000_000);
    for feed in FEEDS {
        assert_eq!(watermark.1.get(feed), Some(1_010_000_000));
    }
    assert!(config.paused);
    assert_eq!(config.max_price_age_secs, 600);
    assert_eq!(allowance, 200 * UNIT);
    assert_eq!(bob_shares, 125 * UNIT);
    assert_eq!(
        metadata,
        (
            String::from_str(&f.e, "Week-one Index"),
            String::from_str(&f.e, "uIDX"),
            7
        )
    );

    let hash = f.e.deployer().upload_contract_wasm(vault_wasm::WASM); // Local host only, no RPC.
    f.e.mock_auths(&[]);
    assert!(c.try_upgrade(&hash).is_err());
    auth(
        &f.e,
        &f.keeper,
        &f.vault,
        "upgrade",
        (&hash,).into_val(&f.e),
    );
    assert!(c.try_upgrade(&hash).is_err());
    auth(&f.e, &f.admin, &f.vault, "upgrade", (&hash,).into_val(&f.e));
    c.upgrade(&hash);
    assert_root_auth(&f.e, &f.admin, &f.vault, "upgrade", (&hash,).into_val(&f.e));

    assert_eq!(c.config(), config);
    assert_eq!(c.constituents(), constituents);
    assert_eq!(c.nav(&f.p()), nav); // Includes every old SAC custody balance and value.
    assert_eq!(c.total_supply(), supply);
    assert_eq!(c.balance(&f.investor), investor_shares);
    assert_eq!(c.balance(&bob), bob_shares);
    assert_eq!(c.allowance(&f.investor, &spender), allowance);
    assert_eq!((c.name(), c.symbol(), c.decimals()), metadata);
    assert_eq!(timestamps(), watermark);
    assert_eq!(c.execution_config(), None);
    assert_eq!(c.swap_record(&f.id(1)), None);
    assert_eq!(
        f.e.as_contract(&f.vault, || (
            f.e.storage().instance().all(),
            f.e.storage().persistent().all(),
            f.e.storage().temporary().all(),
        )),
        stored,
        "every old key/value, not just decoded Config, must survive"
    );

    // The preserved allowance is still usable by its authorized spender.
    auth(
        &f.e,
        &spender,
        &f.vault,
        "transfer_from",
        (&spender, &f.investor, &bob, UNIT).into_val(&f.e),
    );
    shares.transfer_from(&spender, &f.investor, &bob, &UNIT);
    assert_root_auth(
        &f.e,
        &spender,
        &f.vault,
        "transfer_from",
        (&spender, &f.investor, &bob, UNIT).into_val(&f.e),
    );
    assert_eq!(c.allowance(&f.investor, &spender), allowance - UNIT);
    assert_eq!(c.balance(&bob), bob_shares + UNIT);
    assert_eq!(c.total_supply(), supply);

    f.configure();
    let stock = f.basket.get(0).unwrap().0;
    f.authorize_swap(&f.id(1), &f.usdc, &stock, 200 * UNIT, 1, &f.p());
    assert_eq!(
        c.try_execute_swap(&f.id(1), &f.usdc, &stock, &(200 * UNIT), &1, &f.p()),
        Err(Ok(VaultError::Paused))
    );
    auth(&f.e, &f.admin, &f.vault, "unpause", vec![&f.e]);
    c.unpause();
    f.e.mock_auths(&[]);
    assert!(c
        .try_execute_swap(&f.id(1), &f.usdc, &stock, &(200 * UNIT), &1, &f.p())
        .is_err());
    f.e.ledger().set_timestamp(1020);
    f.swap(1, &f.usdc, &stock, 200 * UNIT, 2 * UNIT);
    assert_eq!(timestamps(), watermark); // A newer keeper payload cannot advance investor timestamps.
    assert_eq!(c.nav(&f.p()).total_value, nav.total_value);
    assert_eq!(c.total_supply(), supply);
    f.authorize_swap(&f.id(1), &f.usdc, &stock, 200 * UNIT, 1, &f.p());
    assert_eq!(
        c.try_execute_swap(&f.id(1), &f.usdc, &stock, &(200 * UNIT), &1, &f.p()),
        Err(Ok(VaultError::IntentExecuted))
    );
    assert_eq!(c.swap_record(&f.id(1)).unwrap().amount_out, 2 * UNIT);
}
