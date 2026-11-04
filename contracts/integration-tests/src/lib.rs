//! Full lifecycles against real SACs, native/WASM contracts, and a pinned deployed-v1 upgrade.
#[cfg(test)]
mod week2;

#[cfg(test)]
mod test {
    use soroban_sdk::{
        testutils::{Address as _, Ledger},
        token::{StellarAssetClient, TokenClient},
        Address, Bytes, BytesN, Env, String, Vec,
    };
    use unir_index_vault::{IndexVault, IndexVaultClient, VaultError};
    use unir_mock_pyth_lazer::MockPythLazer;
    const UNIT: i128 = 10_000_000;
    const FEEDS: [u32; 4] = [922, 1314, 1435, 1398];
    #[cfg(feature = "wasm-tests")]
    #[allow(clippy::too_many_arguments)]
    mod vault_wasm {
        soroban_sdk::contractimport!(
            file = "../target/wasm32v1-none/release/unir_index_vault.wasm"
        );
    }
    #[cfg(feature = "wasm-tests")]
    mod oracle_wasm {
        soroban_sdk::contractimport!(
            file = "../target/wasm32v1-none/release/unir_mock_pyth_lazer.wasm"
        );
    }
    fn prices(e: &Env) -> Bytes {
        let mut raw = std::vec![];
        raw.extend_from_slice(&2479346549u32.to_le_bytes());
        raw.extend_from_slice(&1_000_000_000u64.to_le_bytes());
        raw.extend_from_slice(&[3, 4]);
        for id in FEEDS {
            raw.extend_from_slice(&id.to_le_bytes());
            raw.extend_from_slice(&[3, 0]);
            raw.extend_from_slice(&10_000_000i64.to_le_bytes());
            raw.push(4);
            raw.extend_from_slice(&(-5i16).to_le_bytes());
            raw.extend_from_slice(&[12, 1]);
            raw.extend_from_slice(&1_000_000_000u64.to_le_bytes());
        }
        let mut envelope = std::vec![0;71];
        envelope[..4].copy_from_slice(&1296547300u32.to_le_bytes());
        envelope[69..71].copy_from_slice(&(raw.len() as u16).to_le_bytes());
        envelope.extend(raw);
        Bytes::from_slice(e, &envelope)
    }
    fn lifecycle(wasm: bool) {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(1000);
        let admin = Address::generate(&e);
        let alice = Address::generate(&e);
        let bob = Address::generate(&e);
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
        #[cfg(feature = "wasm-tests")]
        let oracle = if wasm {
            e.register(oracle_wasm::WASM, oracle_args)
        } else {
            e.register(MockPythLazer, oracle_args)
        };
        #[cfg(not(feature = "wasm-tests"))]
        let oracle = {
            assert!(!wasm);
            e.register(MockPythLazer, oracle_args)
        };
        let args = (
            admin.clone(),
            usdc.clone(),
            oracle,
            basket.clone(),
            300u64,
            String::from_str(&e, "Index"),
            String::from_str(&e, "IDX"),
        );
        #[cfg(feature = "wasm-tests")]
        let vault = if wasm {
            e.register(vault_wasm::WASM, args)
        } else {
            e.register(IndexVault, args)
        };
        #[cfg(not(feature = "wasm-tests"))]
        let vault = e.register(IndexVault, args);
        let c = IndexVaultClient::new(&e, &vault);
        let p = prices(&e);
        for user in [&alice, &bob] {
            StellarAssetClient::new(&e, &usdc).mint(user, &(10 * UNIT));
        }
        assert_eq!(c.deposit(&alice, &(2 * UNIT), &(2 * UNIT), &p), 2 * UNIT);
        // Deterministic simulated positions, not a swap implementation: 0.005 of each $100 stock.
        for (stock, _, _) in basket.iter() {
            StellarAssetClient::new(&e, &stock).mint(&vault, &50_000);
        }
        let nav = c.nav(&p);
        assert_eq!(nav.total_value, 4 * UNIT);
        assert_eq!(nav.holdings.len(), 4);
        let expected = UNIT * (2 * UNIT + 1) / (4 * UNIT + 1);
        assert_eq!(c.deposit(&bob, &UNIT, &expected, &p), expected);
        let before = c.total_supply();
        assert_eq!(
            c.try_redeem(&alice, &(2 * UNIT), &0, &p),
            Err(Ok(VaultError::InsufficientLiquidity))
        );
        assert_eq!(c.total_supply(), before);
        let out = (5 * UNIT + 1) * (UNIT / 2) / (before + 1);
        assert_eq!(c.redeem(&alice, &(UNIT / 2), &out, &p), out);
        // Pause and stale oracle must never lock the in-kind exit.
        c.pause();
        e.ledger().set_timestamp(2000);
        let remaining = c.balance(&alice);
        c.redeem_in_kind(&alice, &remaining);
        let remaining = c.balance(&bob);
        c.redeem_in_kind(&bob, &remaining);
        assert_eq!(c.total_supply(), 0);
        let cash_dust = TokenClient::new(&e, &usdc).balance(&vault);
        assert!(cash_dust <= 5);
        let total_usdc =
            TokenClient::new(&e, &usdc).balance(&alice) + TokenClient::new(&e, &usdc).balance(&bob);
        assert_eq!(total_usdc + cash_dust, 20 * UNIT);
        for (stock, _, _) in basket.iter() {
            let token = TokenClient::new(&e, &stock);
            let dust = token.balance(&vault);
            assert!(dust <= 2);
            assert_eq!(token.balance(&alice) + token.balance(&bob) + dust, 50_000);
        }
    }
    #[test]
    fn native_lifecycle() {
        lifecycle(false);
    }
    #[cfg(feature = "wasm-tests")]
    #[test]
    fn compiled_wasm_lifecycle() {
        lifecycle(true);
    }
    #[cfg(feature = "wasm-tests")]
    #[test]
    fn wasm_upgrade_requires_admin_and_preserves_state() {
        use unir_mock_pyth_lazer::MockPythLazerClient;
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(1000);
        let admin = Address::generate(&e);
        let user = Address::generate(&e);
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
        let oracle = e.register(
            oracle_wasm::WASM,
            (admin.clone(), None::<BytesN<33>>, None::<u64>),
        );
        let vault = e.register(
            vault_wasm::WASM,
            (
                admin.clone(),
                usdc.clone(),
                oracle.clone(),
                basket,
                300u64,
                String::from_str(&e, "Index"),
                String::from_str(&e, "IDX"),
            ),
        );
        let c = IndexVaultClient::new(&e, &vault);
        StellarAssetClient::new(&e, &usdc).mint(&user, &UNIT);
        c.deposit(&user, &UNIT, &UNIT, &prices(&e));
        let hash = e.deployer().upload_contract_wasm(vault_wasm::WASM);
        e.mock_auths(&[]);
        assert!(c.try_upgrade(&hash).is_err());
        e.mock_all_auths();
        c.upgrade(&hash);
        assert_eq!(e.auths()[0].0, admin);
        assert_eq!(c.total_supply(), UNIT);
        assert_eq!(c.balance(&user), UNIT);
        let mock = MockPythLazerClient::new(&e, &oracle);
        let hash = e.deployer().upload_contract_wasm(oracle_wasm::WASM);
        e.mock_auths(&[]);
        assert!(mock.try_upgrade(&hash).is_err());
        e.mock_all_auths();
        mock.upgrade(&hash);
        assert_eq!(e.auths()[0].0, admin);
        assert_eq!(c.redeem(&user, &UNIT, &UNIT, &prices(&e)), UNIT);
    }
}
