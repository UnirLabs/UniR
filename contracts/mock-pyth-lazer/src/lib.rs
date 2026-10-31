#![no_std]
//! TEST ONLY. ABI-compatible Pyth Lazer mock. Signatures and signer expiry are NOT verified.
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, Address, Bytes, BytesN, Env, Map, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ContractError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidMagic = 3,
    TruncatedData = 4,
    InvalidPayloadLength = 5,
    SignerNotTrusted = 6,
    SignerExpired = 7,
    Unauthorized = 8,
    InvalidPayloadMagic = 9,
    InvalidChannel = 10,
    InvalidProperty = 11,
    InvalidMarketSession = 12,
    InvalidRecoveryId = 13,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Executor,
    TrustedSigners,
}

fn touch(env: &Env) {
    env.storage().instance().extend_ttl(100_000, 500_000);
}
fn executor(env: &Env) -> Result<Address, ContractError> {
    env.storage()
        .instance()
        .get(&DataKey::Executor)
        .ok_or(ContractError::NotInitialized)
}
fn signers(env: &Env) -> Map<BytesN<33>, u64> {
    env.storage()
        .instance()
        .get(&DataKey::TrustedSigners)
        .unwrap_or(Map::new(env))
}

#[contract]
pub struct MockPythLazer;

#[contractimpl]
impl MockPythLazer {
    pub fn __constructor(
        env: Env,
        executor: Address,
        initial_signer: Option<BytesN<33>>,
        initial_signer_expires_at: Option<u64>,
    ) -> Result<(), ContractError> {
        if env.storage().instance().has(&DataKey::Executor) {
            return Err(ContractError::AlreadyInitialized);
        }
        env.storage().instance().set(&DataKey::Executor, &executor);
        let mut signers = Map::new(&env);
        if let (Some(key), Some(expiry)) = (initial_signer, initial_signer_expires_at) {
            if expiry != 0 {
                signers.set(key, expiry);
            }
        }
        env.storage()
            .instance()
            .set(&DataKey::TrustedSigners, &signers);
        touch(&env);
        Ok(())
    }

    /// Accepts ANY signature. Only validates the envelope framing, then returns raw payload bytes.
    /// Never use this verifier with real funds or on mainnet.
    pub fn verify_update(env: Env, data: Bytes) -> Result<Bytes, ContractError> {
        touch(&env);
        if data.len() < 71 {
            return Err(ContractError::TruncatedData);
        }
        let magic = u32::from_le_bytes([
            data.get_unchecked(0),
            data.get_unchecked(1),
            data.get_unchecked(2),
            data.get_unchecked(3),
        ]);
        if magic != 1_296_547_300 {
            return Err(ContractError::InvalidMagic);
        }
        let length = u16::from_le_bytes([data.get_unchecked(69), data.get_unchecked(70)]) as u32;
        if length + 71 != data.len() {
            return Err(ContractError::InvalidPayloadLength);
        }
        Ok(data.slice(71..))
    }

    pub fn update_trusted_signer(
        env: Env,
        pubkey: BytesN<33>,
        expires_at: u64,
    ) -> Result<(), ContractError> {
        executor(&env)?.require_auth();
        let mut entries = signers(&env);
        if expires_at == 0 {
            entries.remove(pubkey);
        } else {
            entries.set(pubkey, expires_at);
        }
        env.storage()
            .instance()
            .set(&DataKey::TrustedSigners, &entries);
        touch(&env);
        Ok(())
    }

    pub fn list_trusted_signers(env: Env) -> Vec<(BytesN<33>, u64)> {
        touch(&env);
        let mut result = Vec::new(&env);
        for entry in signers(&env).iter() {
            result.push_back(entry);
        }
        result
    }

    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), ContractError> {
        executor(&env)?.require_auth();
        touch(&env);
        env.deployer().update_current_contract_wasm(new_wasm_hash);
        Ok(())
    }
}

#[cfg(test)]
mod test;
