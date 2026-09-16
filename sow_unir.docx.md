**INSTAWARD \- STATEMENT OF WORK**

**30-Day Scoped Engagement**

# **1\. Project & Team Information**

| Project Name | UniR |
| :---- | :---- |
| **Builder / Team Name** | UniR Team |
| **Primary Contact** |  |
| **Project’s Github** |  |
| **Ambassador Chapter** | Vietnam |
| **Ambassador Chapter Lead** | Tiffany Hoang |
| **Date Submitted** |  |
| **Suggested Sprint Start Date** |  |
| **Wallet address** |  |

# **2\. Instawards Overview & Intent**

**2.1 Instawards Purpose (for Builder Context)**  
This milestone accelerates the realization of UniR’s vision, funding a high-impact, 30-day technical sprint to build the first **Stellar-native tokenized stock index fund**. UniR leverages the newly expanded liquidity infrastructure on Stellar—specifically **SODAX's integration of Robinhood tokenized stock assets** (such as AAPL, NVDA, TSLA, SPY, and QQQ)—to allow users to deposit Stellar USDC and receive an index token representing a diversified US equity basket, with all asset custody and execution occurring directly on Stellar.

By executing tokenized stock swaps natively on Stellar via SODAX's solver network and Stellar Asset Contracts (SAC), UniR **eliminates the need for cross-chain bridging (Circle CCTP to Solana)**, external chain programs, and complex off-chain broker APIs.

Completion is verifiable through deployed Soroban smart contracts, automated test suites, **live deployment on Stellar Mainnet with real small-capital ($5 \- $10) smoke tests**, verifiable Stellar Expert transaction references, and an end-to-end recorded walkthrough.

# **3\. Problem Statement & Objective**

| Problem Being Addressed | Tokenized US equities and ETFs (Apple, Nvidia, Tesla, S&P 500) are now addressable directly on Stellar via SODAX's Robinhood integration. However, an individual investor holding Stellar USDC must still research single stocks, calculate weightings, manually manage Stellar trustlines, execute separate swaps, and rebalance portfolios. Currently, there is no Stellar-native index product that accepts USDC, issues a single unified portfolio token, and transparently manages an on-chain stock basket with real-time Net Asset Value (NAV) safety protections. |
| :---- | :---- |
| **Objective for this Instaward** | Within 30 calendar days, build, deploy, and demonstrate the UniR technical MVP natively on Stellar: <br>1. Users deposit Stellar USDC into a Soroban strategy vault.<br>2. The vault issues an index token representing a defined basket of Robinhood tokenized stock assets on Stellar (e.g., AAPL, NVDA, TSLA, SPY).<br>3. The system executes basket purchases and sales directly on Stellar via SODAX liquidity routing without cross-chain CCTP bridges.<br>4. The Soroban vault strictly enforces a **5-minute NAV freshness protocol** using real-time price feeds from SODAX Oracle / Pyth.<br>5. The end-to-end lifecycle is validated via an automated test suite and **live Stellar Mainnet smoke testing using small capital ($5 \- $10)** with verifiable Stellar Expert transaction links. |

# **4\. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1  In-Scope Deliverables**

| Deliverable |
| ----- |
| **1\. Hardened Stellar Soroban Index Vault & NAV Security Architecture** <br>Implement and test Soroban smart contracts for the Stellar index-token/vault lifecycle:<br>• Accept Stellar USDC deposits and calculate shares from the latest verified strategy NAV.<br>• Controlled mint and burn of the UniR strategy token.<br>• Store on-chain NAV updates with a strict **5-minute freshness gate**: minting and withdrawal-ticket creation strictly revert if the NAV timestamp is older than 5 minutes.<br>• On-chain withdrawal-ticket lifecycle: burn index tokens, record ticket state, await asset liquidation, and settle USDC.<br>• Role-based administration, pause/kill-switch controls, and security event emissions.<br>**Why this matters:** It gives users an immutable, transparent on-chain representation of the strategy directly on Stellar and prevents mint/redeem transactions against stale or manipulated pricing. |
| **2\. SODAX Liquidity Execution Adapter & Stellar Trustline Orchestrator** <br>Implement the execution service using `@sodax/sdk` and SODAX Swaps API for Stellar-native execution:<br>• Automated Stellar Trustline management for Robinhood SAC tokens (AAPL, NVDA, TSLA, SPY, etc.) via `sodax.spoke.stellar.requestTrustline`.<br>• Same-chain swap orchestration: Stellar USDC $\leftrightarrow$ Robinhood SAC stock tokens on Stellar via SODAX solver intents.<br>• Dual-adapter architecture: (a) Local/Testnet deterministic Mock Adapter for CI/CD automated testing; (b) Live Mainnet Adapter for executing real small-capital ($5 \- $10) smoke tests.<br>• Slippage protection, deadline controls, and retry/fallback state handling.<br>**Why this matters:** Eliminates cross-chain bridge dependencies (no CCTP, no Solana program) while giving UniR direct access to Robinhood stock liquidity natively on Stellar. |
| **3\. NestJS Keeper, NAV Oracle Pipeline & Next.js User MVP** <br>Build application services and user-facing frontend:<br>• **NestJS Keeper:** Vault event indexer; NAV oracle service polling real-time marks from SODAX Oracle API (`/v1/intent/oracle`) or Pyth and submitting authenticated NAV updates to Soroban; automated trade dispatcher submitting SODAX swap intents upon deposit and redemption.<br>• **Next.js UI:** Wallet connection (Freighter, Lobstr), strategy portfolio allocation view, real-time NAV freshness indicator, deposit/mint UX, and redemption ticket tracking.<br>**Why this matters:** Connects the Stellar user experience to automated vault accounting with an auditable operational trail. |
| **4\. Stellar Mainnet Deployment & Small-Capital Smoke Test ($5 \- $10)** <br>Deploy the Soroban vault and index token contracts to Stellar Mainnet and execute live smoke tests with small real capital ($5 \- $10 USDC):<br>• Real USDC deposit into the Soroban vault.<br>• Real swap execution via SODAX into Robinhood SAC stock tokens on Stellar.<br>• Real index token minting to the user.<br>• Real redemption ticket creation, stock liquidation back to USDC, and payout settlement.<br>• Collate all mainnet transaction hashes from Stellar Expert, produce a recorded walkthrough demo, and publish handover documentation.<br>**Why this matters:** Validates production feasibility with real funds and verifiable on-chain proof on Stellar Mainnet while keeping capital risk minimal. |
| **Out-of-Scope (Explicitly Not Included)** <br>Production mainnet scale with large customer TVL; legal, compliance, broker-dealer, KYC/AML, tax, or securities licensing; third-party professional smart-contract audit/certification; cross-chain bridging (CCTP, Wormhole, LayerZero); support for dynamic automated rebalancing beyond the demonstrated basket; mobile application; fiat on/off-ramp; market making or liquidity guarantees. |

**4.2  Deliverable-Aligned Budget Request** 

| Category | Amount | % | Description |
| :---- | ----: | ----: | ----- |
| **Soroban vault, index token, and NAV controls** | 1500 | 30% | Deliverable 1: Stellar vault, NAV freshness gate, ticket lifecycle, access controls, automated unit tests. |
| **SODAX execution adapter & trustline manager** | 1250 | 25% | Deliverable 2: SODAX SDK integration, Stellar SAC trustline handling, swap state machine, mock & live adapters. |
| **NestJS keeper, NAV oracle & Next.js MVP** | 1250 | 25% | Deliverable 3: NestJS indexer, SODAX/Pyth NAV pipeline, Next.js frontend, wallet connection, ticket tracker. |
| **Mainnet deployment, smoke test ($5-$10) & demo** | 1000 | 20% | Deliverable 4: Stellar Mainnet contract deployment, $5-$10 live smoke test execution, video walkthrough, docs. |
| **TOTAL** | **5000** | **100%** |  |

# **5\. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| Week | Planned Work & Expected Output |
| :---- | :---- |
| **Week 1** | **Architecture, Basket Specification & Soroban Vault Contracts**<br>• Finalize the inaugural index strategy basket (e.g., Equal-Weight US Equities: AAPL, NVDA, TSLA, SPY).<br>• Scaffold Next.js, NestJS, and Soroban contract repositories.<br>• Implement Soroban vault primitives: Stellar USDC deposit handling, share calculation, controlled mint/burn, NAV storage, and 5-minute freshness gate.<br>• Implement deterministic Mock SODAX adapter for local testing.<br>**Output:** Technical architecture design, local test harness, Soroban vault contract with passing unit tests. |
| **Week 2** | **SODAX Execution Adapter & Stellar Trustline Orchestration**<br>• Implement `@sodax/sdk` and Swaps API integration for Stellar-native swaps.<br>• Implement automated Stellar trustline management for Robinhood SAC tokens (`requestTrustline`).<br>• Build the NestJS NAV keeper integrating SODAX Oracle API (`/v1/intent/oracle`) / Pyth to feed authenticated NAV updates to the Soroban vault.<br>• Implement deposit swap execution (USDC $\rightarrow$ Stock tokens) and redemption swap execution (Stock tokens $\rightarrow$ USDC).<br>**Output:** Automated SODAX execution adapter and NAV update pipeline working against local/testnet environments. |
| **Week 3** | **End-to-End Application MVP (NestJS + Next.js)**<br>• Connect Next.js frontend to Freighter wallet and Soroban RPC.<br>• Build user interface: strategy allocation breakdown, real-time NAV freshness counter, deposit flow, and withdrawal ticket tracker.<br>• Connect NestJS indexer to Soroban contract events for real-time ticket state updates.<br>• Conduct end-to-end integration testing: Deposit $\rightarrow$ SODAX trade $\rightarrow$ NAV update $\rightarrow$ Withdrawal ticket $\rightarrow$ Settlement.<br>**Output:** Complete working Next.js frontend and NestJS backend ready for mainnet execution. |
| **Week 4** | **Mainnet Deployment, Live Smoke Testing ($5 \- $10) & Handover**<br>• Deploy Soroban vault and index token contracts to Stellar Mainnet.<br>• Configure live Robinhood SAC token addresses on Stellar (AAPL, NVDA, TSLA, SPY).<br>• Execute live Mainnet smoke test with real small capital ($5 \- $10 USDC): real deposit, real SODAX swap into stock tokens, real index mint, real redemption ticket burn, and settlement payout.<br>• Document all Stellar Expert transaction links, record a comprehensive video walkthrough, and deliver the deployment runbook.<br>**Output:** Deployed Mainnet contract IDs, verified Mainnet transaction links, open-source repository, recorded demo video, and completion report. |

# **6\. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1  Planned Evidence to Be Submitted**

| Deliverable | Evidence type | Description |
| :---- | :---- | :---- |
| **Stellar Soroban index vault and NAV controls** | Source repository, Soroban contract IDs, automated test report | Reviewer can inspect the index-token/vault contract, NAV update events, automated tests verifying rejection of stale NAV (> 5 minutes), mint transactions, and withdrawal-ticket creation. |
| **SODAX execution adapter & trustline manager** | Source repository, integration test logs, SDK code references | Reviewer can inspect the `@sodax/sdk` integration code, automated trustline establishment scripts, swap intent builders, and dual mock/live execution adapters. |
| **NestJS keeper, NAV oracle & Next.js UI MVP** | Live UI URL / screenshots, NestJS service logs, recorded demo | Walkthrough showing user connecting Freighter wallet, inspecting basket NAV and freshness status, depositing USDC, and tracking redemption ticket lifecycle. |
| **Stellar Mainnet live smoke test ($5 \- $10)** | Stellar Expert transaction links, wallet address | Real on-chain proof of live mainnet execution: (1) USDC deposit tx, (2) SODAX swap tx into Robinhood SAC stock token, (3) index token mint tx, (4) redemption burn tx, (5) return swap back to USDC tx. |
| **Documentation and handover** | Architecture diagram, README/runbook, video walkthrough | Step-by-step documentation explaining contract architecture, SODAX integration, deployed mainnet addresses, known limitations, and a recorded video demo. |

**6.2  Evidence Verification Checklist (Ambassador Use)**

For each deliverable, the Ambassador Chapter Lead will assess whether evidence is present and sufficient.

| Deliverable | Present | Partial | Missing | Comments |
| :---- | ----- | ----- | ----- | :---- |
| Deliverable 1: Soroban Vault & NAV Controls | ☐ | ☐ | ☐ |  |
| Deliverable 2: SODAX Execution Adapter | ☐ | ☐ | ☐ |  |
| Deliverable 3: NestJS Keeper & Next.js MVP | ☐ | ☐ | ☐ |  |
| Deliverable 4: Mainnet Smoke Test ($5-$10) & Demo | ☐ | ☐ | ☐ |  |

# **7\. Target Customer Profile**

**7.1 Customer Target**  
Describe detail target user that your project solving, must be specific about the type of users

| Customer Target |
| ----- |
| **Target Customer Profile Description** *(Who are you building for? \- Be specific.)* <br>**Primary Target:** Web3 / DeFi investors holding USDC on Stellar who want diversified exposure to tokenized US equities (Robinhood stocks: Apple, Nvidia, Tesla, S&P 500) without the friction of manually selecting stocks, managing Stellar trustlines, or executing separate trades.<br>**Secondary Target:** Stellar ecosystem dApps, fintechs, and wallet providers looking to offer a turnkey, Stellar-native tokenized stock index product protected by automated NAV freshness guards. <br><br>**Key Hypotheses Description** *(What are your core assumptions about the problem and your solution?)* |
| **Hypothesis 1 (Problem):** While Robinhood tokenized stocks are now available on Stellar via SODAX, users face high friction managing individual trustlines, rebalancing portfolios, and monitoring pricing across multiple volatile assets manually.<br>**Hypothesis 2 (Solution):** A single Soroban-based index token backed by a basket of Robinhood stock tokens on Stellar, combined with automated SODAX swap execution and a strict **5-minute NAV freshness guard**, provides a safe, transparent, and seamless investment experience.<br>**Hypothesis 3 (Execution & Trust):** Users and grant reviewers prioritize a simple, Stellar-native execution path verified by real mainnet transactions over complex, fragile multi-chain bridge architectures. |

**7.2 Customer Discovery Activities**   
Describe detail target user that your project solving, must be specific about the type of users

| Customer Discovery Activities  |
| ----- |
| **Customer Discovery Activities** <br>*Describe how your team shape type of users using your project, include the research, evidence (interviews, survey, etc)*<br>1. Conduct structured qualitative interviews with 5 active Web3 investors and Stellar ecosystem participants within the Vietnam Web3 Builder community regarding demand for tokenized US stocks on Stellar.<br>2. Distribute a targeted Google Form survey (~15 respondents) focused on UX friction in managing multiple stock tokens vs holding a single diversified index token.<br>3. Gather technical feedback from local Soroban developers in HCMC on vault safety parameters and NAV freshness window tolerances. |

**7.3 Key Learnings & Evidence**   
**7.3.1 Validated / Invalidated Assumptions**   
• **Validated:** Users strongly prefer a Stellar-native product where all deposits and payouts remain in Stellar USDC, rather than dealing with cross-chain bridge delays (such as 15–20 minute CCTP attestation windows).  
• **Validated:** A 5-minute NAV freshness threshold is considered the sweet spot between oracle update gas efficiency and protecting users from stale pricing arbitrage.  
• **Validated:** Demonstrating a live mainnet smoke test with small funds ($5 \- $10) provides substantially higher credibility and confidence than purely synthetic testnet simulations.

**7.3.2 Supporting Evidence**  
Evidence should be clear, verifiable, and reviewable by the Ambassador Chapter Lead with minimal technical expertise.

| Evidence Type  | Description | Expected Outcome |
| :---- | :---- | :---- |
| **Loom recording of a product demo** | Walkthrough of the Next.js UI, wallet connection, deposit flow, and withdrawal ticket settlement. | Clear, end-to-end recorded demonstration (< 5 mins). |
| **Prove user usages and feedback enhance** | User feedback from 5 local Web3 builders testing the UI and contract interaction. | Completed feedback log with UX improvements documented. |
| **Mainnet on-chain proof** | Stellar Expert links of the $5 \- $10 live smoke test transactions. | Verifiable transaction hashes for deposit, swap, mint, and redemption. |
| **Customer experience optimization plan** | UX refinements implemented based on testing (e.g. automated trustline warnings, clear NAV countdown). | Documented changelog showing UX enhancements. |
| **Other** | Open-source GitHub repository with automated test reports and architectural runbook. | Public GitHub repository with clear instructions. |

**7.4 Planned Customer Development Activities**   
Note: Focus on customer development

**Overall Plan**   
*This is the plan for all of your instawards* 

| Deliverable  | Planned Activity   | Expected Outcome   |
| :---- | :---- | :---- |
| **Deliverable 1** | Interview 5 Soroban developers on vault safety, access control roles, and NAV gate thresholds. | Confirmed 5-min NAV window and security parameters. |
| **Deliverable 2 & 3** | Conduct closed UX review sessions with local Web3 investors testing the Next.js interface and SODAX swap status displays. | Validated UI flow with zero user confusion during deposit and withdrawal ticket states. |
| **Deliverable 4** | Execute live Mainnet smoke test and share verifiable on-chain links with community testers. | Verified on-chain transactions and initial qualitative feedback from early adopters. |

**Detailed plan breakdown for this instaward** 

| Timeline  | Planned Activity   | Expected Outcome   | Tied to Deliverable  |
| :---- | :---- | :---- | :---- |
| **Week 1-2** | Conduct technical UX review sessions with Vietnam Web3 community builders (Stellar developers in HCMC) to refine Soroban vault interaction flows and NAV stale-pricing error displays. | Validated wallet-connection flow, finalized clear error UI/UX specs when NAV exceeds the 5-minute threshold, and zero contract execution confusion. | Deliverable 1 & 2 |
| **Week 3-4** | Execute live Mainnet smoke test with $5 \- $10 capital; conduct walkthrough reviews with 5 beta testers to observe deposit, swap, and redemption ticket transitions. | 5+ verified on-chain transactions on Stellar Expert, completed evidence matrix, and 5 completed user feedback logs. | Deliverable 3 & 4 |

# **8\. Next-Step Alignment**

**8.1. Anticipated Next Step After Completion**

After this Instaward, the most likely next step is:

☑  Apply to SCF Build Award

☐  Continue development independently

☐  Apply for a follow-on Instaward (if eligible)

☐  Seek other ecosystem support (Stellar × CV Labs Accelerator, B2B wallet integration)

☐  Other

# **9\. Instawards Constraints Acknowledgement**

By submitting this SOW, the Builder acknowledges:

☑  This scope will be completed within 30 days or less.

☑  Instawards support execution, not open-ended exploration.

☑  A project may receive no more than two follow-on Instawards.

☑  Each Instaward is capped at $5,000.

☑  Total Instawards funding may not exceed $15,000.

# **10\. Submission Confirmation**

Once finalized, this Statement of Work will be submitted by the Ambassador Chapter Lead via the Instawards Airtable submission form for review and approval.
