extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Instance as _, Address as _, AuthorizedFunction, AuthorizedInvocation, Events,
        Ledger, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    xdr::ToXdr,
    Event, IntoVal, Symbol, Val, Vec,
};
use unir_mock_pyth_lazer::MockPythLazer;

const UNIT: i128 = 10_000_000;

struct Fixture {
    e: Env,
    admin: Address,
    user: Address,
    usdc: Address,
    stock: Address,
    manager: Address,
}

impl Fixture {
    fn new() -> Self {
        let e = Env::default();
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
        let manager = e.register(MockSodax, (admin.clone(), oracle, 300u64, DEFAULT_FEE_BPS));
        let f = Self {
            e,
            admin,
            user,
            usdc,
            stock,
            manager,
        };
        f.market(&f.usdc, 0, 7);
        f.market(&f.stock, 922, 7);
        f.mint(&f.usdc, &f.user, 1000 * UNIT);
        f.mint(&f.stock, &f.manager, 100 * UNIT);
        f.e.mock_auths(&[]);
        f
    }
    fn c(&self) -> MockSodaxClient<'_> {
        MockSodaxClient::new(&self.e, &self.manager)
    }
    fn admin_auth(&self, function: &str, args: Vec<Val>) {
        self.e.mock_auths(&[MockAuth {
            address: &self.admin,
            invoke: &MockAuthInvoke {
                contract: &self.manager,
                fn_name: function,
                args,
                sub_invokes: &[],
            },
        }]);
    }
    fn market(&self, token: &Address, feed: u32, decimals: u32) {
        self.admin_auth("set_market", (token, feed, decimals).into_val(&self.e));
        self.c().set_market(token, &feed, &decimals);
    }
    fn fee(&self, fee: u32) {
        self.admin_auth("set_fee_bps", (fee,).into_val(&self.e));
        self.c().set_fee_bps(&fee);
    }
    fn mint(&self, token: &Address, to: &Address, amount: i128) {
        StellarAssetClient::new(&self.e, token)
            .mock_auths(&[MockAuth {
                address: &self.admin,
                invoke: &MockAuthInvoke {
                    contract: token,
                    fn_name: "mint",
                    args: (to, amount).into_val(&self.e),
                    sub_invokes: &[],
                },
            }])
            .mint(to, &amount);
    }
    fn p(&self) -> Bytes {
        payload(&self.e, 1000, 1000, &[(922, 20_000_000, -5)]) // $200
    }
    fn data(&self, token_out: &Address, min: i128) -> Bytes {
        SwapData {
            token_out: token_out.clone(),
            min_amount_out: min,
            price_update: self.p(),
        }
        .to_xdr(&self.e)
    }
    fn swap_auth(&self, token: &Address, amount: u128, to: &Bytes, data: &Bytes) {
        self.e.mock_auths(&[MockAuth {
            address: &self.user,
            invoke: &MockAuthInvoke {
                contract: &self.manager,
                fn_name: "transfer",
                args: (&self.user, token, amount, to, data).into_val(&self.e),
                sub_invokes: &[MockAuthInvoke {
                    contract: token,
                    fn_name: "transfer",
                    args: (
                        &self.user,
                        &self.manager,
                        i128::try_from(amount).unwrap_or(0),
                    )
                        .into_val(&self.e),
                    sub_invokes: &[],
                }],
            },
        }]);
    }
    fn swap(&self, token: &Address, out: &Address, amount: i128, min: i128) -> i128 {
        let to = self.user.clone().to_xdr(&self.e);
        let data = self.data(out, min);
        self.swap_auth(token, amount as u128, &to, &data);
        self.c()
            .transfer(&self.user, token, &(amount as u128), &to, &data)
    }
    fn sequence(&self) -> u64 {
        self.e.as_contract(&self.manager, || {
            self.e.storage().instance().get(&DataKey::Sequence).unwrap()
        })
    }
}

fn payload(e: &Env, time: u64, feed_time: u64, feeds: &[(u32, i64, i16)]) -> Bytes {
    let mut data = std::vec![];
    data.extend_from_slice(&2479346549u32.to_le_bytes());
    data.extend_from_slice(&(time * 1_000_000).to_le_bytes());
    data.extend_from_slice(&[3, feeds.len() as u8]);
    for (id, price, exponent) in feeds {
        data.extend_from_slice(&id.to_le_bytes());
        data.extend_from_slice(&[3, 0]);
        data.extend_from_slice(&price.to_le_bytes());
        data.push(4);
        data.extend_from_slice(&exponent.to_le_bytes());
        data.extend_from_slice(&[12, 1]);
        data.extend_from_slice(&(feed_time * 1_000_000).to_le_bytes());
    }
    let mut raw = std::vec![0; 71];
    raw[..4].copy_from_slice(&1296547300u32.to_le_bytes());
    raw[69..71].copy_from_slice(&(data.len() as u16).to_le_bytes());
    raw.extend_from_slice(&data);
    Bytes::from_slice(e, &raw)
}

#[test]
fn buy_sell_default_zero_fee_and_sequential_events() {
    let f = Fixture::new();
    assert_eq!(f.swap(&f.usdc, &f.stock, 200 * UNIT, UNIT), UNIT);
    assert!(f.e.events().all().events().contains(
        &IntentFilled {
            id: 1,
            from: f.user.clone(),
            token_in: f.usdc.clone(),
            token_out: f.stock.clone(),
            amount_in: 200 * UNIT,
            amount_out: UNIT,
        }
        .to_xdr(&f.e, &f.manager)
    ));
    assert_eq!(f.c().inventory(&f.usdc), 200 * UNIT);
    assert_eq!(f.c().inventory(&f.stock), 99 * UNIT);
    assert_eq!(f.swap(&f.stock, &f.usdc, UNIT, 200 * UNIT), 200 * UNIT);
    assert!(f.e.events().all().events().contains(
        &IntentFilled {
            id: 2,
            from: f.user.clone(),
            token_in: f.stock.clone(),
            token_out: f.usdc.clone(),
            amount_in: UNIT,
            amount_out: 200 * UNIT,
        }
        .to_xdr(&f.e, &f.manager)
    ));
    assert_eq!(f.c().inventory(&f.usdc), 0);
    assert_eq!(f.c().inventory(&f.stock), 100 * UNIT);
    assert_eq!(
        TokenClient::new(&f.e, &f.usdc).balance(&f.user),
        1000 * UNIT
    );
}

#[test]
fn account_auth_is_exact_manager_and_nested_sac_tree() {
    let f = Fixture::new();
    let amount = (200 * UNIT) as u128;
    let to = f.user.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, UNIT);
    f.swap_auth(&f.usdc, amount, &to, &data);
    f.c().transfer(&f.user, &f.usdc, &amount, &to, &data);
    assert_eq!(
        f.e.auths(),
        std::vec![(
            f.user.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    f.manager.clone(),
                    Symbol::new(&f.e, "transfer"),
                    (&f.user, &f.usdc, amount, &to, &data).into_val(&f.e)
                )),
                sub_invocations: std::vec![AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        f.usdc.clone(),
                        Symbol::new(&f.e, "transfer"),
                        (&f.user, &f.manager, amount as i128).into_val(&f.e)
                    )),
                    sub_invocations: std::vec![],
                }],
            }
        )]
    );
}

#[test]
fn missing_outer_or_nested_account_auth_fails_atomically() {
    let f = Fixture::new();
    let amount = (200 * UNIT) as u128;
    let to = f.user.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, UNIT);
    assert!(f
        .c()
        .try_transfer(&f.user, &f.usdc, &amount, &to, &data)
        .is_err());
    f.e.mock_auths(&[MockAuth {
        address: &f.user,
        invoke: &MockAuthInvoke {
            contract: &f.manager,
            fn_name: "transfer",
            args: (&f.user, &f.usdc, amount, &to, &data).into_val(&f.e),
            sub_invokes: &[],
        },
    }]);
    assert!(f
        .c()
        .try_transfer(&f.user, &f.usdc, &amount, &to, &data)
        .is_err());
    // Authorizing only the inner SAC transfer must not bypass the manager's require_auth.
    f.e.mock_auths(&[MockAuth {
        address: &f.user,
        invoke: &MockAuthInvoke {
            contract: &f.usdc,
            fn_name: "transfer",
            args: (&f.user, &f.manager, amount as i128).into_val(&f.e),
            sub_invokes: &[],
        },
    }]);
    assert!(f
        .c()
        .try_transfer(&f.user, &f.usdc, &amount, &to, &data)
        .is_err());
    assert_eq!(f.sequence(), 0);
    assert_eq!(f.c().inventory(&f.usdc), 0);
    assert_eq!(f.c().inventory(&f.stock), 100 * UNIT);
}

mod custody {
    use super::*;
    use soroban_sdk::{
        auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
        vec,
    };
    #[contract]
    pub struct Custody;
    #[contractimpl]
    impl Custody {
        // Test-only caller: intentionally exposes both correct and missing nested authorization.
        pub fn swap(
            e: Env,
            manager: Address,
            token: Address,
            amount: u128,
            data: Bytes,
            authorize: bool,
        ) -> i128 {
            let from = e.current_contract_address();
            if authorize {
                e.authorize_as_current_contract(vec![
                    &e,
                    InvokerContractAuthEntry::Contract(SubContractInvocation {
                        context: ContractContext {
                            contract: token.clone(),
                            fn_name: Symbol::new(&e, "transfer"),
                            args: (&from, &manager, amount as i128).into_val(&e),
                        },
                        sub_invocations: vec![&e],
                    }),
                ]);
            }
            MockSodaxClient::new(&e, &manager).transfer(
                &from,
                &token,
                &amount,
                &from.clone().to_xdr(&e),
                &data,
            )
        }
    }
}

#[test]
fn contract_caller_needs_nested_sac_preauthorization_not_manager_auth_mock() {
    let f = Fixture::new();
    let custody = f.e.register(custody::Custody, ());
    f.mint(&f.usdc, &custody, 200 * UNIT);
    f.e.mock_auths(&[]); // No account or contract authorization mocking at all.
    let c = custody::CustodyClient::new(&f.e, &custody);
    let data = f.data(&f.stock, UNIT);
    assert!(c
        .try_swap(&f.manager, &f.usdc, &((200 * UNIT) as u128), &data, &false)
        .is_err());
    assert_eq!(
        TokenClient::new(&f.e, &f.usdc).balance(&custody),
        200 * UNIT
    );
    assert_eq!(f.sequence(), 0);
    assert_eq!(
        c.swap(&f.manager, &f.usdc, &((200 * UNIT) as u128), &data, &true),
        UNIT
    );
    assert!(f.e.auths().is_empty()); // All successful authority is real contract-invoker auth.
    assert_eq!(TokenClient::new(&f.e, &f.usdc).balance(&custody), 0);
    assert_eq!(TokenClient::new(&f.e, &f.stock).balance(&custody), UNIT);
}

#[test]
fn explicit_recipient_is_paid_and_bound_to_signed_xdr() {
    let f = Fixture::new();
    let recipient = Address::generate(&f.e);
    let to = recipient.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, UNIT);
    f.swap_auth(&f.usdc, (200 * UNIT) as u128, &to, &data);
    let other = f.user.clone().to_xdr(&f.e);
    assert!(f
        .c()
        .try_transfer(&f.user, &f.usdc, &((200 * UNIT) as u128), &other, &data)
        .is_err());
    f.swap_auth(&f.usdc, (200 * UNIT) as u128, &to, &data);
    f.c()
        .transfer(&f.user, &f.usdc, &((200 * UNIT) as u128), &to, &data);
    assert_eq!(TokenClient::new(&f.e, &f.stock).balance(&recipient), UNIT);
    assert_eq!(TokenClient::new(&f.e, &f.stock).balance(&f.user), 0);
}

#[test]
fn min_out_must_be_positive_and_slippage_preserves_inventory_and_sequence() {
    let f = Fixture::new();
    let to = f.user.clone().to_xdr(&f.e);
    for (min, error) in [
        (0, E::InvalidAmount),
        (-1, E::InvalidAmount),
        (UNIT + 1, E::Slippage),
    ] {
        let data = f.data(&f.stock, min);
        f.swap_auth(&f.usdc, (200 * UNIT) as u128, &to, &data);
        assert_eq!(
            f.c()
                .try_transfer(&f.user, &f.usdc, &((200 * UNIT) as u128), &to, &data),
            Err(Ok(error))
        );
        assert_eq!(f.sequence(), 0);
        assert_eq!(f.c().inventory(&f.usdc), 0);
        assert_eq!(f.c().inventory(&f.stock), 100 * UNIT);
    }
}

#[test]
fn input_amount_bounds_and_zero_output_are_rejected() {
    let f = Fixture::new();
    let to = f.user.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, 1);
    for amount in [0, i128::MAX as u128 + 1, u128::MAX] {
        assert_eq!(
            f.c().try_quote(&f.usdc, &f.stock, &amount, &f.p()),
            Err(Ok(E::InvalidAmount))
        );
        f.swap_auth(&f.usdc, amount, &to, &data);
        assert_eq!(
            f.c().try_transfer(&f.user, &f.usdc, &amount, &to, &data),
            Err(Ok(E::InvalidAmount))
        );
    }
    assert_eq!(
        f.c().try_quote(&f.usdc, &f.stock, &1, &f.p()),
        Err(Ok(E::InvalidAmount))
    );
}

#[test]
fn fee_rounds_once_and_never_overpays() {
    let f = Fixture::new();
    f.fee(37);
    let amount = 200 * UNIT + 799;
    let expected = amount * 9963 / (200 * 10_000);
    assert_eq!(
        f.c().quote(&f.usdc, &f.stock, &(amount as u128), &f.p()),
        expected
    );
    assert_eq!(f.swap(&f.usdc, &f.stock, amount, expected), expected);
    assert_eq!(
        f.c().quote(&f.stock, &f.usdc, &(UNIT as u128), &f.p()),
        1_992_600_000
    );
    f.fee(10_000);
    assert_eq!(
        f.c()
            .try_quote(&f.usdc, &f.stock, &(amount as u128), &f.p()),
        Err(Ok(E::InvalidAmount))
    );
    f.admin_auth("set_fee_bps", (10_001u32,).into_val(&f.e));
    assert_eq!(f.c().try_set_fee_bps(&10_001), Err(Ok(E::InvalidConfig)));
}

#[test]
fn insufficient_inventory_and_input_balance_leave_no_fill() {
    let f = Fixture::new();
    let to = f.user.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, 1);
    let amount = (20_200 * UNIT) as u128; // Wants 101 stock, inventory holds 100.
    f.swap_auth(&f.usdc, amount, &to, &data);
    assert_eq!(
        f.c().try_transfer(&f.user, &f.usdc, &amount, &to, &data),
        Err(Ok(E::InsufficientInventory))
    );
    let amount = (1200 * UNIT) as u128; // Inventory sufficient, user USDC insufficient.
    f.swap_auth(&f.usdc, amount, &to, &data);
    assert!(f
        .c()
        .try_transfer(&f.user, &f.usdc, &amount, &to, &data)
        .is_err());
    assert_eq!(f.sequence(), 0);
    assert_eq!(f.c().inventory(&f.usdc), 0);
    assert_eq!(f.c().inventory(&f.stock), 100 * UNIT);
}

#[test]
fn empty_wrong_type_and_oversized_xdr_are_typed_errors() {
    let f = Fixture::new();
    let good_to = f.user.clone().to_xdr(&f.e);
    let good_data = f.data(&f.stock, 1);
    for (to, data) in [
        (Bytes::new(&f.e), good_data.clone()),
        (7u32.to_xdr(&f.e), good_data.clone()),
        (good_to.clone(), Bytes::new(&f.e)),
        (good_to.clone(), f.stock.clone().to_xdr(&f.e)),
        (Bytes::from_slice(&f.e, &[0; 65]), good_data),
        (good_to, Bytes::from_slice(&f.e, &[0; 4609])),
    ] {
        f.swap_auth(&f.usdc, 200 * UNIT as u128, &to, &data);
        assert_eq!(
            f.c()
                .try_transfer(&f.user, &f.usdc, &(200 * UNIT as u128), &to, &data),
            Err(Ok(E::InvalidXdr))
        );
    }
    assert_eq!(f.sequence(), 0);
}

#[test]
fn malformed_binary_xdr_is_rejected_atomically_by_the_host() {
    let f = Fixture::new();
    let to = f.user.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, 1);
    for (to, data) in [
        (to.slice(..to.len() - 1), data.clone()),
        (to, data.slice(..data.len() - 1)),
    ] {
        f.swap_auth(&f.usdc, (200 * UNIT) as u128, &to, &data);
        assert!(f
            .c()
            .try_transfer(&f.user, &f.usdc, &((200 * UNIT) as u128), &to, &data)
            .is_err());
        assert_eq!(f.sequence(), 0);
        assert_eq!(f.c().inventory(&f.usdc), 0);
        assert_eq!(f.c().inventory(&f.stock), 100 * UNIT);
    }
}

#[test]
fn unknown_tokens_are_never_assumed_to_be_dollars() {
    let f = Fixture::new();
    let unknown =
        f.e.register_stellar_asset_contract_v2(f.admin.clone())
            .address();
    for (input, output) in [(&unknown, &f.stock), (&f.usdc, &unknown)] {
        assert_eq!(
            f.c().try_quote(input, output, &(UNIT as u128), &f.p()),
            Err(Ok(E::UnregisteredMarket))
        );
    }
    assert_eq!(
        f.c().try_inventory(&unknown),
        Err(Ok(E::UnregisteredMarket))
    );
    f.admin_auth("withdraw", (&unknown, &f.user, 1i128).into_val(&f.e));
    assert_eq!(
        f.c().try_withdraw(&unknown, &f.user, &1),
        Err(Ok(E::UnregisteredMarket))
    );
    let entries = f.c().markets();
    assert_eq!(entries.len(), 2);
    assert_eq!(
        entries.get(f.usdc.clone()),
        Some(Market {
            feed_id: 0,
            decimals: 7
        })
    );
    assert_eq!(
        entries.get(f.stock.clone()),
        Some(Market {
            feed_id: 922,
            decimals: 7
        })
    );
}

#[test]
fn market_registration_checks_decimals_and_unique_feeds() {
    let f = Fixture::new();
    let other =
        f.e.register_stellar_asset_contract_v2(f.admin.clone())
            .address();
    for (token, feed, decimals) in [
        (&other, 0, 7),   // Only one explicitly registered dollar token.
        (&other, 923, 6), // Does not match token metadata.
        (&other, 0, 6),
        (&other, 923, 19),
        (&other, 922, 7),
        (&f.manager, 924, 7),
    ] {
        f.admin_auth(
            "set_market",
            (token, feed as u32, decimals as u32).into_val(&f.e),
        );
        assert_eq!(
            f.c()
                .try_set_market(token, &(feed as u32), &(decimals as u32)),
            Err(Ok(E::InvalidMarket))
        );
    }
    f.market(&f.stock, 923, 7); // Updating an existing token is admin-controlled.
    assert_eq!(f.c().markets().get(f.stock.clone()).unwrap().feed_id, 923);
}

#[test]
fn market_registry_is_bounded_and_existing_entries_remain_updatable() {
    let f = Fixture::new();
    for feed in 1..15 {
        let token =
            f.e.register_stellar_asset_contract_v2(f.admin.clone())
                .address();
        f.market(&token, feed, 7);
    }
    assert_eq!(f.c().markets().len(), MAX_MARKETS);
    let other =
        f.e.register_stellar_asset_contract_v2(f.admin.clone())
            .address();
    f.admin_auth("set_market", (&other, 900u32, 7u32).into_val(&f.e));
    assert_eq!(
        f.c().try_set_market(&other, &900, &7),
        Err(Ok(E::InvalidMarket))
    );
    f.market(&f.stock, 923, 7);
}

#[test]
fn admin_functions_reject_missing_or_wrong_authority() {
    let f = Fixture::new();
    assert!(f.c().try_set_fee_bps(&100).is_err());
    assert!(f.c().try_set_market(&f.stock, &923, &7).is_err());
    assert!(f.c().try_withdraw(&f.stock, &f.user, &UNIT).is_err());
    f.e.mock_auths(&[MockAuth {
        address: &f.user,
        invoke: &MockAuthInvoke {
            contract: &f.manager,
            fn_name: "set_fee_bps",
            args: (100u32,).into_val(&f.e),
            sub_invokes: &[],
        },
    }]);
    assert!(f.c().try_set_fee_bps(&100).is_err());
    assert_eq!(f.c().inventory(&f.stock), 100 * UNIT);
    assert_eq!(
        f.c()
            .quote(&f.usdc, &f.stock, &((200 * UNIT) as u128), &f.p()),
        UNIT
    );
}

#[test]
fn upgrade_authority_is_tested_with_a_real_uploaded_wasm() {
    let f = Fixture::new();
    // A real, valid deployed WASM makes auth the only reason for rejection.
    // The target implementation is irrelevant: this tests permission to replace code.
    let wasm: &[u8] =
        include_bytes!("../../integration-tests/fixtures/unir_index_vault_week1.wasm");
    let hash = f.e.deployer().upload_contract_wasm(wasm);
    assert!(f.c().try_upgrade(&hash).is_err());
    f.e.mock_auths(&[MockAuth {
        address: &f.user,
        invoke: &MockAuthInvoke {
            contract: &f.manager,
            fn_name: "upgrade",
            args: (hash.clone(),).into_val(&f.e),
            sub_invokes: &[],
        },
    }]);
    assert!(f.c().try_upgrade(&hash).is_err());
    f.admin_auth("upgrade", (hash.clone(),).into_val(&f.e));
    f.c().upgrade(&hash);
    assert_eq!(f.e.auths()[0].0, f.admin);
}

#[test]
fn admin_withdraw_requires_only_admin_and_manager_direct_sac_auth() {
    let f = Fixture::new();
    let args: Vec<Val> = (&f.stock, &f.user, UNIT).into_val(&f.e);
    f.admin_auth("withdraw", args.clone());
    f.c().withdraw(&f.stock, &f.user, &UNIT);
    assert_eq!(
        f.e.auths(),
        std::vec![(
            f.admin.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    f.manager.clone(),
                    Symbol::new(&f.e, "withdraw"),
                    args
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    assert_eq!(f.c().inventory(&f.stock), 99 * UNIT);
    assert_eq!(TokenClient::new(&f.e, &f.stock).balance(&f.user), UNIT);
    for (amount, error) in [
        (0, E::InvalidAmount),
        (-1, E::InvalidAmount),
        (100 * UNIT, E::InsufficientInventory),
    ] {
        f.admin_auth("withdraw", (&f.stock, &f.user, amount).into_val(&f.e));
        assert_eq!(
            f.c().try_withdraw(&f.stock, &f.user, &amount),
            Err(Ok(error))
        );
    }
}

mod quote_token {
    use super::*;
    #[contract]
    pub struct QuoteToken;
    #[contractimpl]
    impl QuoteToken {
        pub fn __constructor(e: Env, decimals: u32) {
            e.storage().instance().set(&0u32, &decimals);
        }
        pub fn decimals(e: Env) -> u32 {
            e.storage().instance().get(&0u32).unwrap()
        }
    }
}

#[test]
fn quotes_handle_zero_six_seven_eighteen_decimals_and_signed_exponents() {
    let f = Fixture::new();
    for (i, (decimals, price, exp, expected)) in [
        (0u32, 2i64, 2i16, 1i128),
        (6, 20_000_000, -5, 1_000_000),
        (7, 200, 0, 10_000_000),
        (18, 2, 2, 1_000_000_000_000_000_000),
    ]
    .iter()
    .enumerate()
    {
        let token = f.e.register(quote_token::QuoteToken, (*decimals,));
        let feed = 100 + i as u32;
        f.market(&token, feed, *decimals);
        let p = payload(&f.e, 1000, 1000, &[(feed, *price, *exp)]);
        assert_eq!(
            f.c().quote(&f.usdc, &token, &((200 * UNIT) as u128), &p),
            *expected
        );
        assert_eq!(
            f.c().quote(&token, &f.usdc, &(*expected as u128), &p),
            200 * UNIT
        );
    }
}

#[test]
fn stock_to_stock_keeps_sub_usdc_stroop_precision() {
    let f = Fixture::new();
    let input = f.e.register(quote_token::QuoteToken, (0u32,));
    let output = f.e.register(quote_token::QuoteToken, (18u32,));
    f.market(&input, 1, 0);
    f.market(&output, 2, 18);
    let p = payload(&f.e, 1000, 1000, &[(1, 1, -8), (2, 1, -8)]);
    // The input's USD value is below one USDC stroop, but the exact output is one token.
    assert_eq!(
        f.c().quote(&input, &output, &1, &p),
        1_000_000_000_000_000_000
    );
    f.fee(1);
    assert_eq!(
        f.c().quote(&input, &output, &1, &p),
        999_900_000_000_000_000
    );
}

#[test]
fn checked_wide_math_supports_large_valid_amounts_and_rejects_overflow() {
    let f = Fixture::new();
    let p = payload(&f.e, 1000, 1000, &[(922, 1, 0)]);
    assert_eq!(
        f.c().quote(&f.usdc, &f.stock, &(i128::MAX as u128), &p),
        i128::MAX
    );
    let p = payload(&f.e, 1000, 1000, &[(922, 1, -18)]);
    assert_eq!(
        f.c().try_quote(&f.usdc, &f.stock, &(i128::MAX as u128), &p),
        Err(Ok(E::Arithmetic))
    );
    let input = f.e.register(quote_token::QuoteToken, (0u32,));
    let output = f.e.register(quote_token::QuoteToken, (18u32,));
    f.market(&input, 1, 0);
    f.market(&output, 2, 18);
    let p = payload(&f.e, 1000, 1000, &[(1, i64::MAX, 18), (2, 1, -18)]);
    assert_eq!(
        f.c().try_quote(&input, &output, &(i128::MAX as u128), &p),
        Err(Ok(E::Arithmetic))
    );
}

#[test]
fn payload_and_feed_freshness_boundaries_are_enforced() {
    let f = Fixture::new();
    for (time, feed_time, error) in [
        (699, 699, E::StalePrice),
        (1000, 699, E::StalePrice),
        (1061, 1061, E::FuturePrice),
        (1000, 1001, E::InvalidPrice),
    ] {
        let p = payload(&f.e, time, feed_time, &[(922, 200, 0)]);
        assert_eq!(
            f.c()
                .try_quote(&f.usdc, &f.stock, &((200 * UNIT) as u128), &p),
            Err(Ok(error))
        );
    }
    for time in [700, 1060] {
        let p = payload(&f.e, time, time, &[(922, 200, 0)]);
        assert_eq!(
            f.c().quote(&f.usdc, &f.stock, &((200 * UNIT) as u128), &p),
            UNIT
        );
    }
    f.e.ledger().set_timestamp(u64::MAX);
    assert_eq!(
        f.c()
            .try_quote(&f.usdc, &f.stock, &((200 * UNIT) as u128), &f.p()),
        Err(Ok(E::Arithmetic))
    );
}

#[test]
fn missing_duplicate_invalid_and_unverified_prices_fail() {
    let f = Fixture::new();
    for (feeds, error) in [
        (std::vec![], E::MissingFeed),
        (std::vec![(922, 200, 0), (922, 200, 0)], E::DuplicateFeed),
        (std::vec![(922, 0, 0)], E::InvalidPrice),
        (std::vec![(922, -1, 0)], E::InvalidPrice),
        (std::vec![(922, 1, 19)], E::InvalidPrice),
        (std::vec![(922, 1, -19)], E::InvalidPrice),
    ] {
        assert_eq!(
            f.c().try_quote(
                &f.usdc,
                &f.stock,
                &((200 * UNIT) as u128),
                &payload(&f.e, 1000, 1000, &feeds)
            ),
            Err(Ok(error))
        );
    }
    assert_eq!(
        f.c()
            .try_quote(&f.usdc, &f.stock, &(UNIT as u128), &Bytes::new(&f.e)),
        Err(Ok(E::OracleVerifyFailed))
    );
    assert_eq!(
        f.c().try_quote(
            &f.usdc,
            &f.stock,
            &(UNIT as u128),
            &Bytes::from_slice(&f.e, &[0; 4097])
        ),
        Err(Ok(E::InvalidPrice))
    );
}

#[test]
fn same_token_and_manager_recipient_swaps_are_rejected() {
    let f = Fixture::new();
    assert_eq!(
        f.c().try_quote(&f.usdc, &f.usdc, &(UNIT as u128), &f.p()),
        Err(Ok(E::InvalidSwap))
    );
    let to = f.manager.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, 1);
    f.swap_auth(&f.usdc, (200 * UNIT) as u128, &to, &data);
    assert_eq!(
        f.c()
            .try_transfer(&f.user, &f.usdc, &((200 * UNIT) as u128), &to, &data),
        Err(Ok(E::InvalidSwap))
    );
}

#[test]
fn instance_state_ttl_is_extended_and_sequence_overflow_rolls_back() {
    let f = Fixture::new();
    f.e.as_contract(&f.manager, || {
        assert!(f.e.storage().instance().get_ttl() >= 500_000);
        f.e.storage().instance().set(&DataKey::Sequence, &u64::MAX);
    });
    let to = f.user.clone().to_xdr(&f.e);
    let data = f.data(&f.stock, 1);
    f.swap_auth(&f.usdc, (200 * UNIT) as u128, &to, &data);
    assert_eq!(
        f.c()
            .try_transfer(&f.user, &f.usdc, &((200 * UNIT) as u128), &to, &data),
        Err(Ok(E::Arithmetic))
    );
    assert_eq!(f.c().inventory(&f.usdc), 0);
    assert_eq!(f.sequence(), u64::MAX);
}

#[test]
fn constructor_rejects_invalid_config_without_partial_state() {
    let e = Env::default();
    let id = e.register(
        MockSodax,
        (Address::generate(&e), Address::generate(&e), 300u64, 0u32),
    );
    e.as_contract(&id, || {
        for (age, fee) in [(0, 0), (u64::MAX, 0), (300, 10_001)] {
            assert_eq!(
                MockSodax::__constructor(
                    e.clone(),
                    Address::generate(&e),
                    Address::generate(&e),
                    age,
                    fee
                ),
                Err(E::InvalidConfig)
            );
        }
        assert_eq!(config(&e).unwrap().fee_bps, 0);
        assert_eq!(config(&e).unwrap().max_price_age_secs, 300);
    });
}
