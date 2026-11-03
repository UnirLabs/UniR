// Historical public evidence from contracts/README.md and contracts/deployments/testnet-smoke.json.
// These are recorded outcomes, not live test runs or live balances.
export const week1Evidence = {
  date: "2026-10-31",
  sourceUrl:
    "https://github.com/UnirLabs/UniR/blob/main/contracts/README.md",
  tests: 25,
  assertions: 283,
  transactions: 9,
  negativeSimulations: 7,
  milestones: [
    {
      title: "Deposit 2 USDC",
      result: "2 uIDX minted instantly at $1/share.",
      proof: [
        {
          label: "deposit-2-usdc",
          hash: "1cd5bdd57007796ddbcec7f75ec49684ab5a05e935458a9588691b402ab24547"
        }
      ]
    },
    {
      title: "Seed mock holdings",
      result:
        "0.005 of each mock stock donated to the vault, adding $2 at fabricated $100 prices. No swaps.",
      proof: [
        {
          label: "mint-AAPL",
          hash: "dec43d11774ca1e3bd933c8ededa93e8ace5bc35bba7e7420afbdcbefcc4cf18"
        },
        {
          label: "mint-NVDA",
          hash: "1b67d889990879a999635c191ef2500871979571c7db316f4797fa2fff958a5f"
        },
        {
          label: "mint-TSLA",
          hash: "9def22bb5e442161998c4fc2343a0321417e42bf379e43e489f2f9371dbd48c9"
        },
        {
          label: "mint-SPY",
          hash: "5efedcba612d5a135aa6bd3efde3ddbe5978e889d51335115c39e3967bebd3f3"
        }
      ]
    },
    {
      title: "Deposit 1 USDC",
      result: "0.5 uIDX minted using the increased custody NAV.",
      proof: [
        {
          label: "deposit-1-usdc",
          hash: "65699aee3f004d15f31a17b29686acec507d736d02b6ad45f0f1ae9e2c939437"
        }
      ]
    },
    {
      title: "Redeem 0.5 uIDX",
      result: "0.9999999 USDC returned.",
      proof: [
        {
          label: "redeem-partial-usdc",
          hash: "d013765d9e8d8d5e7db0a39b79b2c96c66dea095a63ea5f6f0ba858bfde1f0b4"
        }
      ]
    },
    {
      title: "Redeem 2 uIDX in-kind",
      result: "2 USDC + 0.0049999 of each mock stock returned. Real share supply becomes zero.",
      proof: [
        {
          label: "redeem-all-remaining-in-kind",
          hash: "dc4bf37abcfe962b4e221c1bbda357409cd96a706bff9bb28a7bc914473b64ae"
        }
      ]
    }
  ],
  trustlines: "21832c120e66d55b9696c5ba3891be187cb203da143229bbbc4ab3449e95cc45"
} as const;
