//! Step-3 native adapter tests. No blanket auth mocking, including fixture setup.
extern crate std;

use super::*;
use soroban_sdk::{
    contracttype,
    testutils::{
        storage::Persistent as _, Address as _, AuthorizedFunction, AuthorizedInvocation, Events,
        Ledger, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    vec,
    xdr::FromXdr,
    Event, IntoVal, Map, Symbol, Val,
};
use unir_mock_pyth_lazer::MockPythLazer;
use unir_mock_sodax::{MockSodax, MockSodaxClient};

const UNIT: i128 = 10_000_000;

fn auth(e: &Env, who: &Address, contract: &Address, name: &str, args: Vec<Val>) {
    e.mock_auths(&[MockAuth {
        address: who,
        invoke: &MockAuthInvoke {
            contract,
            fn_name: name,
            args,
            sub_invokes: &[],
        },
    }]);
}

fn payload(e: &Env, time: u64, price: i64, exponent: i16) -> Bytes {
    let mut raw = std::vec![0; 71];
    raw[..4].copy_from_slice(&1_296_547_300u32.to_le_bytes());
    let mut data = std::vec![];
    data.extend_from_slice(&2_479_346_549u32.to_le_bytes());
    data.extend_from_slice(&(time * 1_000_000).to_le_bytes());
    data.extend_from_slice(&[3, 1]);
    data.extend_from_slice(&922u32.to_le_bytes());
    data.extend_from_slice(&[3, 0]);
    data.extend_from_slice(&price.to_le_bytes());
    data.push(4);
    data.extend_from_slice(&exponent.to_le_bytes());
    data.extend_from_slice(&[12, 1]);
    data.extend_from_slice(&(time * 1_000_000).to_le_bytes());
    raw[69..71].copy_from_slice(&(data.len() as u16).to_le_bytes());
    raw.extend_from_slice(&data);
    Bytes::from_slice(e, &raw)
}

struct Fixture {
    e: Env,
    admin: Address,
    investor: Address,
    keeper: Address,
    usdc: Address,
    stock: Address,
    manager: Address,
    vault: Address,
}

impl Fixture {
    fn new() -> Self {
        Self::build(None)
    }

    fn build(decimals: Option<u32>) -> Self {
        let e = Env::default();
        e.ledger().set_sequence_number(100);
        e.ledger().set_timestamp(1000);
        let admin = Address::generate(&e);
        let investor = Address::generate(&e);
        let keeper = Address::generate(&e);
        let usdc = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let stock = match decimals {
            None => e
                .register_stellar_asset_contract_v2(admin.clone())
                .address(),
            Some(n) => e.register(decimal_token::DecimalToken, (admin.clone(), n)),
        };
        let oracle = e.register(
            MockPythLazer,
            (admin.clone(), None::<BytesN<33>>, None::<u64>),
        );
        let manager = e.register(MockSodax, (admin.clone(), oracle.clone(), 300u64, 0u32));
        let vault = e.register(
            IndexVault,
            (
                admin.clone(),
                usdc.clone(),
                oracle,
                vec![&e, (stock.clone(), 922u32, 10_000u32)],
                300u64,
                String::from_str(&e, "Index"),
                String::from_str(&e, "IDX"),
            ),
        );
        let f = Self {
            e,
            admin,
            investor,
            keeper,
            usdc,
            stock,
            manager,
            vault,
        };
        for (token, feed, decimals) in [
            (&f.usdc, 0u32, 7u32),
            (&f.stock, 922, decimals.unwrap_or(7)),
        ] {
            auth(
                &f.e,
                &f.admin,
                &f.manager,
                "set_market",
                (token, feed, decimals).into_val(&f.e),
            );
            MockSodaxClient::new(&f.e, &f.manager).set_market(token, &feed, &decimals);
        }
        f.mint(&f.usdc, &f.investor, 2000 * UNIT);
        f.mint(
            &f.stock,
            &f.manager,
            100 * 10i128.pow(decimals.unwrap_or(7)),
        );
        f.deposit(1000 * UNIT, &f.p());
        f.configure(&f.execution());
        f.e.mock_auths(&[]);
        f
    }
    fn c(&self) -> IndexVaultClient<'_> {
        IndexVaultClient::new(&self.e, &self.vault)
    }
    fn p(&self) -> Bytes {
        payload(&self.e, 1000, 20_000_000, -5)
    }
    fn id(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.e, &[n; 32])
    }
    fn execution(&self) -> ExecutionConfig {
        ExecutionConfig {
            asset_manager: self.manager.clone(),
            keeper: self.keeper.clone(),
            reserve_bps: 1000,
            max_slippage_bps: 100,
        }
    }
    fn configure(&self, cfg: &ExecutionConfig) {
        auth(
            &self.e,
            &self.admin,
            &self.vault,
            "set_execution",
            (cfg,).into_val(&self.e),
        );
        self.c().set_execution(cfg);
    }
    fn mint(&self, token: &Address, to: &Address, amount: i128) {
        auth(
            &self.e,
            &self.admin,
            token,
            "mint",
            (to, amount).into_val(&self.e),
        );
        // Custom decimal token deliberately shares the SAC mint signature.
        StellarAssetClient::new(&self.e, token).mint(to, &amount);
    }
    fn deposit(&self, amount: i128, p: &Bytes) {
        self.e.mock_auths(&[MockAuth {
            address: &self.investor,
            invoke: &MockAuthInvoke {
                contract: &self.vault,
                fn_name: "deposit",
                args: (&self.investor, amount, 1i128, p).into_val(&self.e),
                sub_invokes: &[MockAuthInvoke {
                    contract: &self.usdc,
                    fn_name: "transfer",
                    args: (&self.investor, &self.vault, amount).into_val(&self.e),
                    sub_invokes: &[],
                }],
            },
        }]);
        self.c().deposit(&self.investor, &amount, &1, p);
    }
    fn authorize(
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
    fn buy(&self, n: u8, amount: i128, minimum: i128) -> i128 {
        let id = self.id(n);
        let p = self.p();
        self.authorize(&id, &self.usdc, &self.stock, amount, minimum, &p);
        self.c()
            .execute_swap(&id, &self.usdc, &self.stock, &amount, &minimum, &p)
    }
    #[allow(clippy::too_many_arguments)]
    fn reject(
        &self,
        n: u8,
        input: &Address,
        output: &Address,
        amount: i128,
        minimum: i128,
        error: VaultError,
    ) {
        let id = self.id(n);
        let p = self.p();
        let before = self.balances();
        self.authorize(&id, input, output, amount, minimum, &p);
        assert_eq!(
            self.c()
                .try_execute_swap(&id, input, output, &amount, &minimum, &p),
            Err(Ok(error))
        );
        assert_eq!(self.balances(), before);
        assert_eq!(self.c().swap_record(&id), None);
    }
    fn balances(&self) -> (i128, i128, i128, i128, i128) {
        let cash = TokenClient::new(&self.e, &self.usdc);
        let stock = TokenClient::new(&self.e, &self.stock);
        (
            cash.balance(&self.vault),
            stock.balance(&self.vault),
            cash.balance(&self.manager),
            stock.balance(&self.manager),
            self.c().total_supply(),
        )
    }
}

#[test]
fn execution_configuration_is_separate_validated_and_admin_only() {
    let f = Fixture::new();
    let old = f.c().config();
    let execution = f.execution();
    f.e.as_contract(&f.vault, || {
        f.e.storage().instance().remove(&DataKey::Execution)
    });
    assert_eq!(f.c().execution_config(), None);
    assert_eq!(
        f.c()
            .try_execute_swap(&f.id(1), &f.usdc, &f.stock, &UNIT, &1, &f.p()),
        Err(Ok(VaultError::ExecutionNotConfigured))
    );
    f.e.mock_auths(&[]);
    assert!(f.c().try_set_execution(&execution).is_err());
    auth(
        &f.e,
        &f.keeper,
        &f.vault,
        "set_execution",
        (&execution,).into_val(&f.e),
    );
    assert!(f.c().try_set_execution(&execution).is_err());
    for cfg in [
        ExecutionConfig {
            reserve_bps: 10_001,
            ..execution.clone()
        },
        ExecutionConfig {
            max_slippage_bps: 501,
            ..execution.clone()
        },
        ExecutionConfig {
            asset_manager: f.vault.clone(),
            ..execution.clone()
        },
        ExecutionConfig {
            keeper: f.vault.clone(),
            ..execution.clone()
        },
    ] {
        auth(
            &f.e,
            &f.admin,
            &f.vault,
            "set_execution",
            (&cfg,).into_val(&f.e),
        );
        assert_eq!(
            f.c().try_set_execution(&cfg),
            Err(Ok(VaultError::InvalidConfig))
        );
        assert_eq!(f.c().execution_config(), None);
    }
    f.configure(&execution);
    assert_eq!(
        f.e.auths(),
        std::vec![(
            f.admin.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    f.vault.clone(),
                    Symbol::new(&f.e, "set_execution"),
                    (&execution,).into_val(&f.e)
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    assert!(f.e.events().all().events().contains(
        &ExecutionConfigured {
            execution: execution.clone()
        }
        .to_xdr(&f.e, &f.vault)
    ));
    assert_eq!(f.c().execution_config(), Some(execution));
    assert_eq!(f.c().config(), old); // Week-1 stored Config and event ABI remain independent.
}

#[test]
fn strict_keeper_only_root_auth_still_executes_real_vault_manager_sac_tree() {
    let f = Fixture::new();
    let amount = 200 * UNIT;
    let id = f.id(1);
    let p = f.p();
    // Only the keeper is mocked. The vault and AM have no mocked signatures.
    assert_eq!(f.buy(1, amount, 1), UNIT);
    assert_eq!(
        f.e.auths(),
        std::vec![(
            f.keeper.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    f.vault.clone(),
                    Symbol::new(&f.e, "execute_swap"),
                    (&id, &f.usdc, &f.stock, amount, 1i128, &p).into_val(&f.e)
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    assert!(f.e.events().all().events().contains(
        &SwapExecuted {
            intent_id: id.clone(),
            token_in: f.usdc.clone(),
            token_out: f.stock.clone(),
            amount_in: amount,
            amount_out: UNIT,
            nav: 1000 * UNIT,
        }
        .to_xdr(&f.e, &f.vault)
    ));
    assert_eq!(
        f.c().swap_record(&id),
        Some(SwapRecord {
            token_in: f.usdc.clone(),
            token_out: f.stock.clone(),
            amount_in: amount,
            amount_out: UNIT,
            ledger: 100,
        })
    );
    assert_eq!(
        f.balances(),
        (800 * UNIT, UNIT, 200 * UNIT, 99 * UNIT, 1000 * UNIT)
    );
}

#[test]
fn missing_wrong_and_argument_mismatched_keeper_authorization_cannot_spend() {
    let f = Fixture::new();
    let id = f.id(1);
    let p = f.p();
    let before = f.balances();
    assert!(f
        .c()
        .try_execute_swap(&id, &f.usdc, &f.stock, &UNIT, &1, &p)
        .is_err());
    for wrong in [&f.admin, &f.investor] {
        auth(
            &f.e,
            wrong,
            &f.vault,
            "execute_swap",
            (&id, &f.usdc, &f.stock, UNIT, 1i128, &p).into_val(&f.e),
        );
        assert!(f
            .c()
            .try_execute_swap(&id, &f.usdc, &f.stock, &UNIT, &1, &p)
            .is_err());
    }
    f.authorize(&id, &f.usdc, &f.stock, UNIT, 1, &p);
    assert!(f
        .c()
        .try_execute_swap(&id, &f.usdc, &f.stock, &(UNIT + 1), &1, &p)
        .is_err());
    f.authorize(&id, &f.usdc, &f.stock, UNIT, 1, &p);
    assert!(f
        .c()
        .try_execute_swap(&f.id(2), &f.usdc, &f.stock, &UNIT, &1, &p)
        .is_err());
    assert_eq!(f.balances(), before);
    assert_eq!(f.c().swap_record(&id), None);
}

#[test]
fn buy_sell_conserve_nav_shares_and_investor_balances_at_zero_fee() {
    let f = Fixture::new();
    let before = f.c().nav(&f.p());
    let investor_cash = TokenClient::new(&f.e, &f.usdc).balance(&f.investor);
    assert_eq!(f.buy(1, 200 * UNIT, 1), UNIT);
    let after_buy = f.c().nav(&f.p());
    assert_eq!(after_buy.total_value, before.total_value);
    assert_eq!(after_buy.nav_per_share, before.nav_per_share);
    let id = f.id(2);
    f.authorize(&id, &f.stock, &f.usdc, UNIT, 1, &f.p());
    assert_eq!(
        f.c()
            .execute_swap(&id, &f.stock, &f.usdc, &UNIT, &1, &f.p()),
        200 * UNIT
    );
    assert_eq!(f.c().nav(&f.p()), before);
    assert_eq!(f.c().balance(&f.investor), 1000 * UNIT);
    assert_eq!(
        TokenClient::new(&f.e, &f.usdc).balance(&f.investor),
        investor_cash
    );
    assert_eq!(f.c().swap_record(&id).unwrap().amount_out, 200 * UNIT);
}

#[test]
fn buys_preserve_ten_percent_total_nav_reserve_not_ten_percent_cash() {
    let f = Fixture::new();
    f.reject(
        1,
        &f.usdc,
        &f.stock,
        900 * UNIT + 1,
        1,
        VaultError::ReserveBreached,
    );
    f.buy(2, 400 * UNIT, 1); // $600 cash + $400 stock; reserve remains $100.
    f.reject(
        3,
        &f.usdc,
        &f.stock,
        500 * UNIT + 1,
        1,
        VaultError::ReserveBreached,
    );
    f.buy(4, 500 * UNIT, 1);
    assert_eq!(f.c().nav(&f.p()).usdc_balance, 100 * UNIT);
    assert_eq!(f.c().nav(&f.p()).total_value, 1000 * UNIT);
    f.reject(5, &f.usdc, &f.stock, 1, 1, VaultError::ReserveBreached);
}

#[test]
fn fully_reserved_cash_blocks_buys_and_sells_cannot_exceed_custody() {
    let f = Fixture::new();
    f.configure(&ExecutionConfig {
        reserve_bps: 10_000,
        ..f.execution()
    });
    f.reject(1, &f.usdc, &f.stock, UNIT, 1, VaultError::ReserveBreached);
    f.configure(&f.execution());
    f.reject(
        2,
        &f.stock,
        &f.usdc,
        1,
        1,
        VaultError::InsufficientLiquidity,
    );
    f.buy(3, 200 * UNIT, 1);
    f.reject(
        4,
        &f.stock,
        &f.usdc,
        UNIT + 1,
        1,
        VaultError::InsufficientLiquidity,
    );
    // A donation increases total NAV/reserve, potentially putting cash below target.
    f.mint(&f.stock, &f.vault, 100 * UNIT);
    f.reject(5, &f.usdc, &f.stock, 1, 1, VaultError::ReserveBreached);
    f.authorize(&f.id(6), &f.stock, &f.usdc, UNIT, 1, &f.p());
    assert_eq!(
        f.c()
            .execute_swap(&f.id(6), &f.stock, &f.usdc, &UNIT, &1, &f.p()),
        200 * UNIT
    );
}

#[test]
fn invalid_pairs_amounts_and_nonpositive_minimum_never_create_receipts() {
    let f = Fixture::new();
    let unknown = Address::generate(&f.e);
    for (input, output) in [
        (&f.usdc, &f.usdc),
        (&f.stock, &f.stock),
        (&f.stock, &unknown),
        (&f.usdc, &unknown),
        (&unknown, &f.usdc),
    ] {
        f.reject(1, input, output, UNIT, 1, VaultError::InvalidSwap);
    }
    for (amount, minimum) in [(0, 1), (-1, 1), (UNIT, 0), (UNIT, -1)] {
        f.reject(
            2,
            &f.usdc,
            &f.stock,
            amount,
            minimum,
            VaultError::InvalidAmount,
        );
    }
    assert_eq!(f.c().swap_record(&f.id(99)), None);
}

#[test]
fn intent_id_deduplicates_even_with_changed_args_or_keeper() {
    let f = Fixture::new();
    f.buy(1, 200 * UNIT, 1);
    let id = f.id(1);
    let record = f.c().swap_record(&id);
    let before = f.balances();
    f.authorize(&id, &f.stock, &f.usdc, UNIT, 1, &f.p());
    assert_eq!(
        f.c()
            .try_execute_swap(&id, &f.stock, &f.usdc, &UNIT, &1, &f.p()),
        Err(Ok(VaultError::IntentExecuted))
    );
    let new_keeper = Address::generate(&f.e);
    f.configure(&ExecutionConfig {
        keeper: new_keeper.clone(),
        ..f.execution()
    });
    f.authorize(&id, &f.usdc, &f.stock, UNIT, 1, &f.p());
    assert!(f
        .c()
        .try_execute_swap(&id, &f.usdc, &f.stock, &UNIT, &1, &f.p())
        .is_err());
    auth(
        &f.e,
        &new_keeper,
        &f.vault,
        "execute_swap",
        (&id, &f.usdc, &f.stock, UNIT, 1i128, f.p()).into_val(&f.e),
    );
    assert_eq!(
        f.c()
            .try_execute_swap(&id, &f.usdc, &f.stock, &UNIT, &1, &f.p()),
        Err(Ok(VaultError::IntentExecuted))
    );
    assert_eq!(f.c().swap_record(&id), record);
    assert_eq!(f.balances(), before);
}

#[test]
fn durable_receipt_ttl_extends_on_read_and_survives_archival_without_replay() {
    let f = Fixture::new();
    f.buy(1, 200 * UNIT, 1);
    let id = f.id(1);
    let key = DataKey::Swap(id.clone());
    let record = f.c().swap_record(&id);
    f.e.as_contract(&f.vault, || {
        assert_eq!(
            f.e.storage().persistent().get::<_, SwapRecord>(&key),
            record
        );
        assert!(!f.e.storage().temporary().has(&key));
        assert_eq!(f.e.storage().persistent().get_ttl(&key), 500_000);
    });
    f.e.ledger().set_sequence_number(400_101);
    assert_eq!(f.c().swap_record(&id), record);
    assert_eq!(
        f.e.as_contract(&f.vault, || f.e.storage().persistent().get_ttl(&key)),
        500_000
    );
    // Advance past live_until. Host recording-mode restoration retains persistent
    // values (temporary entries would be deleted). Replay must fail BEFORE a view
    // has a chance to restore/touch the receipt explicitly.
    f.e.ledger().set_sequence_number(900_102);
    f.authorize(&id, &f.usdc, &f.stock, 200 * UNIT, 1, &f.p());
    assert_eq!(
        f.c()
            .try_execute_swap(&id, &f.usdc, &f.stock, &(200 * UNIT), &1, &f.p()),
        Err(Ok(VaultError::IntentExecuted))
    );
    assert_eq!(f.c().swap_record(&id), record);
    assert_eq!(
        f.e.as_contract(&f.vault, || f.e.storage().persistent().get_ttl(&key)),
        500_000
    );
    assert_eq!(f.balances().0, 800 * UNIT);
}

#[test]
fn weak_minimum_cannot_bypass_oracle_floor_and_failed_id_can_retry() {
    let f = Fixture::new();
    auth(
        &f.e,
        &f.admin,
        &f.manager,
        "set_fee_bps",
        (101u32,).into_val(&f.e),
    );
    MockSodaxClient::new(&f.e, &f.manager).set_fee_bps(&101);
    f.reject(1, &f.usdc, &f.stock, 200 * UNIT, 1, VaultError::Slippage);
    auth(
        &f.e,
        &f.admin,
        &f.manager,
        "set_fee_bps",
        (100u32,).into_val(&f.e),
    );
    MockSodaxClient::new(&f.e, &f.manager).set_fee_bps(&100);
    assert_eq!(f.buy(1, 200 * UNIT, 1), UNIT * 99 / 100);
    assert_eq!(f.c().nav(&f.p()).total_value, 998 * UNIT);
    f.reject(2, &f.usdc, &f.stock, 200 * UNIT, UNIT, VaultError::Slippage);
}

#[test]
fn paused_execution_cannot_spend_but_unpausing_can_retry_same_intent() {
    let f = Fixture::new();
    auth(&f.e, &f.admin, &f.vault, "pause", vec![&f.e]);
    f.c().pause();
    f.reject(1, &f.usdc, &f.stock, UNIT, 1, VaultError::Paused);
    auth(&f.e, &f.admin, &f.vault, "unpause", vec![&f.e]);
    f.c().unpause();
    assert_eq!(f.buy(1, 200 * UNIT, 1), UNIT);
}

#[test]
fn keeper_pricing_enforces_freshness_without_advancing_investor_high_water_marks() {
    let f = Fixture::new();
    let watermarks = || {
        f.e.as_contract(&f.vault, || {
            (
                f.e.storage()
                    .instance()
                    .get::<_, u64>(&DataKey::LastPriceTs)
                    .unwrap(),
                f.e.storage()
                    .instance()
                    .get::<_, Map<u32, u64>>(&DataKey::LastFeedTs)
                    .unwrap(),
            )
        })
    };
    let before = watermarks();
    let newer = payload(&f.e, 1010, 20_000_000, -5);
    f.authorize(&f.id(1), &f.usdc, &f.stock, 200 * UNIT, 1, &newer);
    assert_eq!(
        f.c()
            .execute_swap(&f.id(1), &f.usdc, &f.stock, &(200 * UNIT), &1, &newer),
        UNIT
    );
    assert_eq!(watermarks(), before);
    f.deposit(UNIT, &f.p()); // Still accepts the investor's earlier, fresh timestamp.
    for (time, error) in [
        (999, VaultError::OlderPrice),
        (699, VaultError::StalePrice),
        (1061, VaultError::FuturePrice),
    ] {
        let p = payload(&f.e, time, 20_000_000, -5);
        f.authorize(&f.id(2), &f.usdc, &f.stock, UNIT, 1, &p);
        assert_eq!(
            f.c()
                .try_execute_swap(&f.id(2), &f.usdc, &f.stock, &UNIT, &1, &p),
            Err(Ok(error))
        );
        assert_eq!(f.c().swap_record(&f.id(2)), None);
    }
    assert_eq!(watermarks(), before);
}

mod malicious {
    use super::*;
    #[contract]
    pub struct MaliciousManager;
    #[contractimpl]
    impl MaliciousManager {
        pub fn __constructor(e: Env, mode: u32) {
            e.storage().instance().set(&0u32, &mode);
        }
        pub fn calls(e: Env) -> u32 {
            e.storage().instance().get(&1u32).unwrap_or(0)
        }
        pub fn minimum(e: Env) -> i128 {
            e.storage().instance().get(&2u32).unwrap_or(0)
        }
        pub fn transfer(
            e: Env,
            from: Address,
            token: Address,
            amount: u128,
            to: Bytes,
            data: Bytes,
        ) -> i128 {
            from.require_auth(); // Proves the direct vault→AM frame is automatically authorized.
            let manager = e.current_contract_address();
            let recipient = Address::from_xdr(&e, &to).unwrap();
            let data = sodax::SwapData::from_xdr(&e, &data).unwrap();
            let mode: u32 = e.storage().instance().get(&0u32).unwrap();
            e.storage()
                .instance()
                .set(&1u32, &(Self::calls(e.clone()) + 1));
            e.storage().instance().set(&2u32, &data.min_amount_out);
            let input = TokenClient::new(&e, &token);
            if mode != 0 {
                let debit = amount as i128 + if mode == 4 { 1 } else { 0 };
                let destination = if mode == 5 {
                    recipient.clone()
                } else {
                    manager.clone()
                };
                // Wrong amount/destination must not match vault's exact nested SAC auth.
                input.transfer(&from, &destination, &debit);
            }
            if mode == 6 {
                soroban_sdk::panic_with_error!(&e, VaultError::InvalidSwap);
            }
            if mode == 7 {
                input.transfer(&manager, &from, &1);
            }
            if mode == 8 {
                input.transfer(&from, &manager, &(amount as i128));
            }
            if mode != 3 {
                let out = data.min_amount_out - if mode == 1 { 1 } else { 0 };
                TokenClient::new(&e, &data.token_out).transfer(&manager, &recipient, &out);
            }
            if mode == 2 {
                -123
            } else {
                i128::MAX
            } // Deliberately forged return values.
        }
    }
}

#[test]
fn malicious_manager_delta_mismatches_roll_back_both_tokens_and_nested_state() {
    for mode in [0u32, 1, 3, 7] {
        let f = Fixture::new();
        let manager = f.e.register(malicious::MaliciousManager, (mode,));
        f.mint(&f.stock, &manager, 10 * UNIT);
        f.configure(&ExecutionConfig {
            asset_manager: manager.clone(),
            ..f.execution()
        });
        f.reject(1, &f.usdc, &f.stock, 200 * UNIT, 1, VaultError::SwapDelta);
        assert_eq!(
            malicious::MaliciousManagerClient::new(&f.e, &manager).calls(),
            0
        );
        assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&manager), 0);
        assert_eq!(
            TokenClient::new(&f.e, &f.stock).balance(&manager),
            10 * UNIT
        );
    }
}

#[test]
fn nested_sac_authorization_is_exact_single_use_and_failed_manager_calls_rollback() {
    for mode in [4u32, 5, 6, 8] {
        let f = Fixture::new();
        let manager = f.e.register(malicious::MaliciousManager, (mode,));
        f.mint(&f.stock, &manager, 10 * UNIT);
        f.configure(&ExecutionConfig {
            asset_manager: manager.clone(),
            ..f.execution()
        });
        // No vault/manager mock auth exists. Over-debit, wrong recipient, second debit
        // and a callee trap after a successful debit all revert through the adapter.
        f.reject(1, &f.usdc, &f.stock, 200 * UNIT, 1, VaultError::Slippage);
        assert_eq!(
            malicious::MaliciousManagerClient::new(&f.e, &manager).calls(),
            0
        );
        assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&manager), 0);
        assert_eq!(
            TokenClient::new(&f.e, &f.stock).balance(&manager),
            10 * UNIT
        );
    }
}

#[test]
fn actual_balance_deltas_not_forged_manager_return_are_recorded() {
    let f = Fixture::new();
    let manager = f.e.register(malicious::MaliciousManager, (2u32,));
    f.mint(&f.stock, &manager, 10 * UNIT);
    f.configure(&ExecutionConfig {
        asset_manager: manager.clone(),
        ..f.execution()
    });
    let minimum = UNIT * 99 / 100;
    assert_eq!(f.buy(1, 200 * UNIT, 1), minimum); // AM returns -123, not this amount.
    assert_eq!(f.c().swap_record(&f.id(1)).unwrap().amount_out, minimum);
    assert_eq!(
        malicious::MaliciousManagerClient::new(&f.e, &manager).minimum(),
        minimum
    );
    assert_eq!(f.c().nav(&f.p()).total_value, 998 * UNIT);
    // A caller's stronger minimum must also reach the AM unchanged.
    assert_eq!(f.buy(2, 200 * UNIT, UNIT + 1), UNIT + 1);
    assert_eq!(
        malicious::MaliciousManagerClient::new(&f.e, &manager).minimum(),
        UNIT + 1
    );
}

mod decimal_token {
    use super::*;
    #[contracttype]
    #[derive(Clone)]
    enum Key {
        Admin,
        Decimals,
        Balance(Address),
    }
    #[contract]
    pub struct DecimalToken;
    #[contractimpl]
    impl DecimalToken {
        pub fn __constructor(e: Env, admin: Address, decimals: u32) {
            e.storage().instance().set(&Key::Admin, &admin);
            e.storage().instance().set(&Key::Decimals, &decimals);
        }
        pub fn decimals(e: Env) -> u32 {
            e.storage().instance().get(&Key::Decimals).unwrap()
        }
        pub fn balance(e: Env, id: Address) -> i128 {
            e.storage().persistent().get(&Key::Balance(id)).unwrap_or(0)
        }
        pub fn mint(e: Env, to: Address, amount: i128) {
            e.storage()
                .instance()
                .get::<_, Address>(&Key::Admin)
                .unwrap()
                .require_auth();
            assert!(amount > 0);
            let next = Self::balance(e.clone(), to.clone())
                .checked_add(amount)
                .unwrap();
            e.storage().persistent().set(&Key::Balance(to), &next);
        }
        pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            let balance = Self::balance(e.clone(), from.clone());
            assert!(amount >= 0 && balance >= amount);
            e.storage()
                .persistent()
                .set(&Key::Balance(from), &(balance - amount));
            let next = Self::balance(e.clone(), to.clone())
                .checked_add(amount)
                .unwrap();
            e.storage().persistent().set(&Key::Balance(to), &next);
        }
    }
}

#[test]
fn adapter_buy_sell_math_handles_mixed_decimals_and_positive_negative_exponents() {
    for (decimals, price, exponent) in [
        (0u32, 2i64, 2i16),
        (6, 20_000_000, -5),
        (7, 200, 0),
        (18, 2, 2),
    ] {
        let f = Fixture::build(Some(decimals));
        let p = payload(&f.e, 1000, price, exponent);
        let unit = 10i128.pow(decimals);
        f.authorize(&f.id(1), &f.usdc, &f.stock, 200 * UNIT, 1, &p);
        assert_eq!(
            f.c()
                .execute_swap(&f.id(1), &f.usdc, &f.stock, &(200 * UNIT), &1, &p),
            unit
        );
        f.authorize(&f.id(2), &f.stock, &f.usdc, unit, 1, &p);
        assert_eq!(
            f.c()
                .execute_swap(&f.id(2), &f.stock, &f.usdc, &unit, &1, &p),
            200 * UNIT
        );
        assert_eq!(f.c().nav(&p).total_value, 1000 * UNIT);
    }
}

#[test]
fn sub_stroop_price_and_unrepresentable_output_fail_safely() {
    let f = Fixture::build(Some(18));
    let p = payload(&f.e, 1000, 1, -8); // $0.00000001; not rounded to zero before inverse quote.
    f.authorize(&f.id(1), &f.usdc, &f.stock, 1, 1, &p);
    assert_eq!(
        f.c().execute_swap(&f.id(1), &f.usdc, &f.stock, &1, &1, &p),
        10_000_000_000_000_000_000
    );
    f.authorize(
        &f.id(2),
        &f.stock,
        &f.usdc,
        10_000_000_000_000_000_000,
        1,
        &p,
    );
    assert_eq!(
        f.c().execute_swap(
            &f.id(2),
            &f.stock,
            &f.usdc,
            &10_000_000_000_000_000_000,
            &1,
            &p
        ),
        1
    );
    let p = payload(&f.e, 1000, 1, -18);
    // 900,000 USDC at 18 decimals and price 1e-18 exceeds i128 output capacity.
    // Keep the amount within the reserve to reach fair-quote math.
    f.mint(&f.usdc, &f.vault, 1_000_000 * UNIT);
    f.authorize(&f.id(3), &f.usdc, &f.stock, 900_000 * UNIT, 1, &p);
    assert_eq!(
        f.c()
            .try_execute_swap(&f.id(3), &f.usdc, &f.stock, &(900_000 * UNIT), &1, &p),
        Err(Ok(VaultError::Arithmetic))
    );
    assert_eq!(f.c().swap_record(&f.id(3)), None);
}

#[test]
fn tiny_zero_fair_quote_never_authorizes_a_zero_output_fill() {
    let f = Fixture::new();
    f.reject(1, &f.usdc, &f.stock, 1, 1, VaultError::Slippage);
}
