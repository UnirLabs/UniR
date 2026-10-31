extern crate std;
use super::*;
use soroban_sdk::{testutils::Address as _, IntoVal};

fn setup() -> (Env, Address, Address) {
    let e = Env::default();
    let admin = Address::generate(&e);
    let id = e.register(
        MockPythLazer,
        (admin.clone(), None::<BytesN<33>>, None::<u64>),
    );
    (e, id, admin)
}
fn envelope(e: &Env) -> Bytes {
    let mut raw = std::vec![0; 71];
    raw[..4].copy_from_slice(&1_296_547_300u32.to_le_bytes());
    raw[69] = 3;
    raw.extend_from_slice(&[1, 2, 3]);
    Bytes::from_slice(e, &raw)
}
#[test]
fn accepts_zero_signature_and_returns_payload() {
    let (e, id, _) = setup();
    assert_eq!(
        MockPythLazerClient::new(&e, &id).verify_update(&envelope(&e)),
        Bytes::from_slice(&e, &[1, 2, 3])
    );
}
#[test]
fn validates_framing() {
    let (e, id, _) = setup();
    let c = MockPythLazerClient::new(&e, &id);
    assert_eq!(
        c.try_verify_update(&Bytes::new(&e)),
        Err(Ok(ContractError::TruncatedData))
    );
    let mut data = envelope(&e);
    data.set(0, 0);
    assert_eq!(
        c.try_verify_update(&data),
        Err(Ok(ContractError::InvalidMagic))
    );
    let mut data = envelope(&e);
    data.set(69, 9);
    assert_eq!(
        c.try_verify_update(&data),
        Err(Ok(ContractError::InvalidPayloadLength))
    );
}
#[test]
fn signer_management_requires_executor() {
    let (e, id, admin) = setup();
    let c = MockPythLazerClient::new(&e, &id);
    let key = BytesN::from_array(&e, &[3; 33]);
    assert!(c.try_update_trusted_signer(&key, &100).is_err());
    e.mock_all_auths();
    c.update_trusted_signer(&key, &100);
    let auths = e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, admin);
    assert_eq!(
        auths[0].1.function,
        soroban_sdk::testutils::AuthorizedFunction::Contract((
            id.clone(),
            soroban_sdk::Symbol::new(&e, "update_trusted_signer"),
            (&key, 100u64).into_val(&e)
        ))
    );
    assert_eq!(c.list_trusted_signers().get(0), Some((key.clone(), 100)));
    c.update_trusted_signer(&key, &0);
    assert!(c.list_trusted_signers().is_empty());
}
#[test]
fn upgrade_requires_executor() {
    let (e, id, _) = setup();
    assert!(MockPythLazerClient::new(&e, &id)
        .try_upgrade(&BytesN::from_array(&e, &[0; 32]))
        .is_err());
}
