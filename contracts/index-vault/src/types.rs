use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, Vec};

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum VaultError {
    InvalidConfig = 1,
    InvalidAmount = 2,
    Paused = 3,
    OracleVerifyFailed = 4,
    MissingFeed = 5,
    InvalidPrice = 6,
    StalePrice = 7,
    FuturePrice = 8,
    OlderPrice = 9,
    Arithmetic = 10,
    Slippage = 11,
    InsufficientLiquidity = 12,
    InsufficientShares = 13,
    DuplicateFeed = 14,
    ExecutionNotConfigured = 15,
    IntentExecuted = 16,
    InvalidSwap = 17,
    ReserveBreached = 18,
    SwapDelta = 19,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Constituent {
    pub token: Address,
    pub feed_id: u32,
    pub weight_bps: u32,
    pub decimals: u32,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub usdc: Address,
    pub oracle: Address,
    pub max_price_age_secs: u64,
    pub paused: bool,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Holding {
    pub token: Address,
    pub feed_id: u32,
    pub balance: i128,
    pub price: i64,
    pub exponent: i32,
    pub value: i128,
    pub timestamp_us: u64,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavBreakdown {
    pub usdc_balance: i128,
    pub holdings: Vec<Holding>,
    pub total_value: i128,
    pub total_supply: i128,
    pub nav_per_share: i128,
    pub price_timestamp_us: u64,
}

#[contractevent]
pub struct Deposit {
    #[topic]
    pub from: Address,
    pub usdc_amount: i128,
    pub shares: i128,
    pub nav: i128,
    pub price_ts: u64,
}
#[contractevent]
pub struct Redeem {
    #[topic]
    pub from: Address,
    pub usdc_amount: i128,
    pub shares: i128,
    pub nav: i128,
    pub price_ts: u64,
}
#[contractevent]
pub struct RedeemInKind {
    #[topic]
    pub from: Address,
    pub shares: i128,
    pub payouts: Vec<(Address, i128)>,
}
#[contractevent]
pub struct ConfigChanged {
    pub config: Config,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExecutionConfig {
    pub asset_manager: Address,
    pub keeper: Address,
    pub reserve_bps: u32,
    pub max_slippage_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SwapRecord {
    pub token_in: Address,
    pub token_out: Address,
    pub amount_in: i128,
    pub amount_out: i128,
    pub ledger: u32,
}

#[contractevent]
pub struct ExecutionConfigured {
    pub execution: ExecutionConfig,
}

#[contractevent]
pub struct SwapExecuted {
    #[topic]
    pub intent_id: BytesN<32>,
    pub token_in: Address,
    pub token_out: Address,
    pub amount_in: i128,
    pub amount_out: i128,
    pub nav: i128,
}

#[contracttype]
#[derive(Clone)]
pub(crate) enum DataKey {
    Config,
    Constituents,
    LastPriceTs,
    LastFeedTs,
    Execution,
    Swap(BytesN<32>),
}
