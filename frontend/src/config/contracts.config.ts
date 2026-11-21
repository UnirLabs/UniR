// Public TESTNET ONLY snapshot of contracts/deployments/testnet.json (v2, 2026-11-04 upgrade).
// Update alongside the evidence after an explicitly approved new deployment. No secrets.
// Stock SACs are classic assets `<feed.code>:<stockIssuer>`; USDC is Circle testnet USDC.
export const contractsConfig = {
  network: "TESTNET",
  networkPassphrase: "Test SDF Network ; September 2015",
  deployedAt: "2026-10-31T16:36:11.706Z",
  sourceAccount: "GAM6UMIDEHSUTJCBWOK5M6YDDTFTPA5IALVIOQDPON7CNPEHDLFXPBFQ",
  usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  usdcCode: "USDC",
  stockIssuer: "GAM6UMIDEHSUTJCBWOK5M6YDDTFTPA5IALVIOQDPON7CNPEHDLFXPBFQ",
  manifestVersion: 2,
  mockSodax: "CA57ZHJABUDXMJHZOHLTP5E4HJM4ZXRORWYNHJWP5AEMJYEWHDQLKL5J",
  keeper: "GDUP7CGETI5P6DHWHCYFJBA7RE57B66WTX3XFWM6XDLXBN3CZNVK2AFZ",
  executionStartLedger: 5551780,
  oracle: "CAHNIYOFQT7XM6IJTFJ4S5USMOWZNZW2C6G7PT4B7BPXGF7OJ6EAUR6P",
  vault: "CDFBRYZCIFR6AHKKOACI6VWMULCBPEIMC6UAK6KJMQSV5N7AP5VEVXIW",
  usdc: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  feeds: [
    {
      code: "AAPL",
      feedId: 922,
      token: "CDWRNMT73UJQTOAKELN5EK5QDB2YJVQHEBA4IIW6YPA4AOGWRC2Z5G2N",
      weightBps: 2500
    },
    {
      code: "NVDA",
      feedId: 1314,
      token: "CCKYXWPZ6P6IDYMGET2RBZMOLIQC7C76KU3JV7JMOWSPP4CYY4RFFLJS",
      weightBps: 2500
    },
    {
      code: "TSLA",
      feedId: 1435,
      token: "CCJIXJ7ZU7WZ2OTOQIIIEEGARGRKCLZHHFIEYFQZ3ZMXGTZSL3TQHALI",
      weightBps: 2500
    },
    {
      code: "SPY",
      feedId: 1398,
      token: "CC7SC7CCDZVKPEZFTZ6R2BFPYZ7X7OR7WQSQ3PC4NEZ7RD4DDRS2IP4H",
      weightBps: 2500
    }
  ]
} as const;
