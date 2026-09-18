**INSTAWARD \- STATEMENT OF WORK**

**30-Day Scoped Engagement**

# **1\. Project & Team Information**

| Project Name | UniR |
| :---- | :---- |
| **Builder / Team Name** | Zen Nguyen |
| **Primary Contact** | duyn.38817@gmail.com |
| **Project’s Github** | https://github.com/UnirLabs |
| **Ambassador Chapter** | Vietnam |
| **Ambassador Chapter Lead** | Tiffany Hoang |
| **Date Submitted** |  |
| **Suggested Sprint Start Date** |  |
| **Wallet address** | GCQJRXZMMMJ3COCIN7MG23OJYRCN7QQV62K5JAZOSCK6PJAMY4H5GS3B |

# **2\. Instawards Overview & Intent**

**2.1 Instawards Purpose (for Builder Context)**  
*"Tokenization makes individual assets investable on-chain. UniR turns those assets into a buyable investment strategy."*

While tokenized stocks (Apple, Nvidia, Tesla) enable access to single equities on-chain, an investor holding $1,000 or $10,000 still faces analysis paralysis: what to buy, how to allocate, and when to rebalance. UniR turns proven investment methodologies (e.g. Equal-Weight US Market Leaders) into executable, 1-click portfolio index tokens directly on Stellar Soroban.

Completion is verifiable through deployed Soroban smart contracts, automated test suites, and live Stellar Mainnet smoke tests ($5 \- $10 real capital) with verifiable Stellar Expert and SODAX Scan references.

# **3\. Problem Statement & Objective**

| Problem Being Addressed | Investors face heavy friction: picking single stocks, calculating allocations, managing multiple trustlines, and executing separate swaps. Stellar lacks a modular multi-portfolio index protocol that offers users a choice among distinct strategies and automates basket rebalancing with on-chain NAV safety. |
| :---- | :---- |
| **Objective for this Instaward** | Within 30 days, build, deploy, and demonstrate the UniR technical MVP natively on Stellar across four functional areas: 1\. Core Vault & Direct SODAX Execution: 1-click USDC deposit to mint SEP-41 shares, 5-minute Ed25519 NAV freshness gate, and direct SODAX Asset Manager execution without hot wallets. 2\. Multi-Portfolio Strategy Engine: Admin strategy management to create/configure 2+ distinct portfolios, and interactive strategy selection for users. 3\. Automated Rebalancing Engine: Drift-based (Δ\>3%−5%) and periodic rebalancing orchestrating multi-leg SODAX swaps with NAV conservation. 4\. Mainnet Verification & Smoke Tests: End-to-end deployment and live smoke tests ($5–$10) validating issuance, live rebalancing, and redemption on Stellar Mainnet. |

# **4\. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1  In-Scope Deliverables**

| Deliverable |
| ----- |
| **1\. Soroban Multi-Strategy Vault & NAV Security Engine**  Implement Soroban smart contracts for the index lifecycle: 1-click deposit pulling USDC SAC, SEP-41 Index Shares minting based on authenticated NAV, on-chain 5-minute NAV freshness gate with Ed25519 attestation, baseline uncredited tracking, and 1-click redemption tickets. Include multi-strategy registry architecture supporting 2+ distinct portfolios with isolated NAV accounting and separate SEP-41 share tokens, alongside Admin entrypoints with access controls.  **Why this matters:** Establishes the foundational non-custodial vault and multi-strategy registry with tamper-proof NAV accounting. |
| **2\. Direct SODAX Execution Adapter & Rebalancing Engine**  Implement direct contract call adapter to SODAX Stellar Asset Manager (transfer) via env.authorize\_as\_current\_contract with mock and live modes, routing multi-leg swaps with distinct txHashes for SODAX Relayer compatibility. Implement on-chain rebalance\_strategy entrypoint enforcing slippage limits, constituent weight bounds, and NAV conservation.  **Why this matters:** Eliminates cross-chain bridge risks by routing trades directly into native Stellar liquidity and enables automated rebalancing to prevent asset drift.  |
| **3\. NestJS Keeper, NAV Oracle & Next.js Full-Stack Application**  Build backend services: NestJS Keeper calculating real-time basket NAV from SODAX Oracle API / Pyth, issuing signed Ed25519 attestations, dispatching swap intents, and monitoring allocation drift to trigger rebalancing. Build Next.js UI: Freighter wallet connection, multi-portfolio strategy selector (2+ strategies), target vs. actual weight visualizer (drift indicator), live NAV freshness countdown, deposit/redeem modals, and Admin strategy management portal.  **Why this matters:** Delivers a seamless 1-click investor experience while automating oracle signing, drift tracking, and admin strategy controls.  |
| **4\. Stellar Mainnet Deployment, Multi-Strategy Smoke Tests & Handover** Deploy Soroban vault, multi-portfolio registry, and rebalance contracts to Stellar Mainnet. Execute live smoke tests with small real capital ($5–$10 USDC) across two phases: (a) baseline smoke test on inaugural basket (AAPL, NVDA, TSLA, SPY) verifying 1-click deposit, share minting, SODAX swaps, and redemption; (b) multi-portfolio deposit and live rebalance swap sequence via SODAX, verifying NAV conservation on-chain. Collate Stellar Expert / SODAX Scan links, record Loom demo video, and publish documentation/runbook.  **Why this matters:** Verifies production feasibility and end-to-end multi-portfolio rebalancing on Stellar Mainnet with verifiable on-chain proof. |
| **Out-of-Scope (Explicitly Not Included)** Production mainnet launch with large TVL; legal, compliance, broker-dealer, KYC/AML, tax, or securities licensing; third-party smart-contract audit; mobile app; fiat on/off-ramp; market making or liquidity guarantees. |

**4.2  Deliverable-Aligned Budget Request** 

| Category | Amount | % | Description |
| :---- | ----: | ----: | :---- |
| **Soroban multi-strategy vault & NAV security engine** | 1500 | 30% | Deliverable 1: Core vault, SEP-41 shares, multi-strategy registry (2+ portfolios), Admin controls, Ed25519 NAV gate, unit tests. |
| **Direct SODAX execution adapter & rebalancing engine** | 1250 | 25% | Deliverable 2: Direct AssetManager caller, multi-leg swap router, on-chain rebalancing logic, slippage controls, mock/live adapters. |
| **NestJS keeper, NAV oracle & Next.js application** | 1250 | 25% | Deliverable 3: Real-time NAV signer, drift monitor, Next.js 1-click UI, multi-portfolio selector, admin portal, event indexer. |
| **Mainnet deployment, smoke test ($5-$10) & demo** | 1000 | 20% | Deliverable 4: Stellar Mainnet deployment, baseline & rebalance smoke tests ($5–$10), video demo, docs, and runbook. |
| **TOTAL** | **5000** | **100%** |  |

# 

# **5\. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| Week | Planned Work & Expected Output |
| :---- | :---- |
| **Week 1** | **Core Soroban Vault & SODAX Execution Adapter** Scaffold Next.js, NestJS, and Soroban repositories. Implement Soroban core vault primitives: 1-click deposit, SEP-41 Index Shares, Ed25519 NAV verification, 5-minute freshness gate, baseline tracking, and redemption tickets. Build direct contract call adapter to SODAX Stellar Asset Manager (transfer). Implement NestJS Keeper with real-time NAV oracle and multi-leg swap dispatcher. **Output:** Core vault contracts, SODAX adapter, and NestJS keeper passing unit and integration tests locally.  |
| **Week 2** | **Next.js 1-Click UI & Baseline Mainnet Smoke Test ($5 \- $10)** Connect Next.js frontend to Freighter wallet and Soroban RPC. Build 1-click UI: basket breakdown, NAV freshness countdown, deposit modal, and redemption tracker. Integrate frontend with NestJS Keeper for signed attestations. Deploy core vault to Stellar Mainnet and execute baseline smoke test ($5–$10 USDC across AAPL, NVDA, TSLA, SPY), verifying deposits, SODAX swaps, and redemptions. **Output:** End-to-end working MVP deployed to Stellar Mainnet with verified transaction hashes on Stellar Expert and SODAX Scan.  |
| **Week 3** | **Multi-Portfolio Strategy Engine & Admin Management (2+ Portfolios)** Extend Soroban contracts to support 2 or more distinct strategies (e.g. US Tech Leaders and US Broad Market Core) with isolated NAV accounting and separate SEP-41 tokens. Implement Admin entrypoints (create\_strategy, update\_target\_weights, set\_strategy\_status). Extend NestJS strategy catalog API. Build Next.js portfolio selector for users and Admin management panel for creating/updating strategies. **Output:** Multi-portfolio smart contracts deployed, Admin management functional, and UI supporting strategy switching.  |
| **Week 4** | **Automated Rebalancing Engine, Mainnet Smoke Test & Handover** Implement on-chain rebalance\_strategy entrypoint enforcing slippage limits and NAV conservation. Build NestJS drift keeper (Δ\>3%−5%) and SODAX rebalance trade orchestrator. Add UI drift indicator and rebalance activity log. Deploy updated contracts to Stellar Mainnet, execute live multi-portfolio & rebalance smoke test ($5–$10), record Loom demo video, and publish documentation/runbook. **Output:** Live multi-portfolio and rebalancing system on Stellar Mainnet, verified on-chain proofs, demo video, and final report.  |

# **6\. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1  Planned Evidence to Be Submitted**

| Deliverable | Evidence type | Description |
| :---- | :---- | :---- |
| **Soroban multi-strategy vault & NAV security engine** | Source repository, contract IDs, automated test report | Reviewer can inspect vault contracts, SEP-41 share accounting, multi-strategy registry, admin strategy creation/update controls, Ed25519 5-min freshness gate, and unit tests. |
| **Direct SODAX execution adapter & rebalancing engine** | Source repository, integration test logs, SDK references | Reviewer can inspect direct SODAX AssetManager invocation, multi-leg swap router, on-chain rebalancing logic, slippage controls, and mock/live execution adapters. |
| **NestJS keeper, NAV oracle & Next.js application** | Live UI URL / screenshots, NestJS service logs, recorded demo | Reviewer can inspect real-time NAV oracle signer, drift monitor, Next.js 1-click UI, multi-portfolio selector (2+ strategies), and Admin strategy management portal. |
| **Mainnet deployment, multi-strategy smoke tests & handover** | Stellar Expert links, SODAX Scan links, demo video, runbook | Real on-chain proof: baseline $5–$10 deposit/swaps/redeem, multi-portfolio deposit, live SODAX rebalance swaps, and redemption settlement; recorded video walkthrough (\< 5 mins). |
| **Documentation and handover** | Architecture diagram, README/runbook, video walkthrough | Documentation explaining multi-portfolio architecture, SODAX integration, rebalancing mechanics, deployed mainnet addresses, and demo video. |

**6.2  Evidence Verification Checklist (Ambassador Use)**

For each deliverable, the Ambassador Chapter Lead will assess whether evidence is present and sufficient.

| Deliverable | Present | Partial | Missing | Comments |
| :---- | ----- | ----- | ----- | :---- |
| Deliverable 1 | ☐ | ☐ | ☐ |  |
| Deliverable 2 | ☐ | ☐ | ☐ |  |
| Deliverable 3 | ☐ | ☐ | ☐ |  |
|  | ☐ | ☐ | ☐ |  |

# **7\. Target Customer Profile**

**7.1 Customer Target**  
Describe detail target user that your project solving, must be specific about the type of users

| Customer Target |
| ----- |
| **Target Customer ProfileDescription** *(Who are you building for? \- Be specific.)* **Primary Target:** veryday Web3 & DeFi investors holding $500 – $10,000 in USDC on Stellar who want passive, diversified exposure to top-tier US equities without the friction of stock picking, portfolio rebalancing, or manual trade execution. **Secondary Target:** Stellar-native fintechs, neobanks, and wallet providers (e.g., Beans, Decaf, Lobstr) looking to offer their retail users a turnkey "Save & Invest" equity index product directly inside their applications.**Key Hypotheses Description** *(What are your core assumptions about the problem and your solution?)* |
| **Hypothesis 1 (Problem):** Individual tokenized stocks solve asset accessibility but fail to solve portfolio management: retail investors lack the time or tooling to construct and rebalance equity baskets on Stellar manually, leading to severe allocation drift. **Hypothesis 2 (Solution):** Packaging proven investment methodologies into a choice of distinct thematic portfolio tokens on Stellar, supported by 1-click deposits, transparent NAV pricing, and automated rebalancing, drastically reduces barriers to entry and preserves target risk profiles. **Hypothesis 3 (UX)**: Users prioritize a non-custodial, 1-click Stellar-native execution path where assets stay on Stellar, rather than navigating multi-chain bridge complexity. |

**7.2 Customer Discovery Activities**   
Describe detail target user that your project solving, must be specific about the type of users

| Customer Discovery Activities  |
| ----- |
| **Customer Discovery Activities** *Describe how your team shape type of users using your project, include the research, evidence (interviews, survey, etc) Conducte structured qualitative interviews with 5 active Web3 investors and Solana/Stellar ecosystem participants within the Vietnam Web3 Builder community. Distribute a targeted Google Form survey (\~15 respondents) focused on cross-chain asset management friction and demand for Stellar-native index products.*  |

**7.3 Key Learnings & Evidence**   
**7.3.1 Validated / Invalidated Assumptions**   
**Note:** Summarize what has been confirmed or disproven through the discovery activities above.

**7.3.2 Supporting Evidence**  
Evidence should be clear, verifiable, and reviewable by the Ambassador Chapter Lead with minimal technical expertise.

| Evidence Type  | Description | Expected Outcome |
| :---- | :---- | :---- |
| **Loom recording of a product demo** |  |  |
| **Prove user usages and feedback enhance** *\- Data records show that user actively use your product (database of transactions, volume, etc.), besides must have the form for user to feedback about product \- Real life usage (link video demo, etc)* |  |  |
| **Google Analytics or website traffic report**  |  |  |
| **Customer experience optimization plan** *\- You can list down evidence based on user experience that you have improved. Such as:  1st week: cut off user fee 20%2nd week: speed up trx 1s 3rd week: beta test users etc.* |  |  |
| **Other** *Other metrics related to develop your user base* |  |  |

**7.4 Planned Customer Development Activities**   
Note: Focus on customer development

**Overall Plan**   
*This is the plan for all of your instawards* 

| Deliverable  | Planned Activity   | Expected Outcome   |
| :---- | :---- | :---- |
| **Deliverable 1** | Interview 5 Soroban developers on vault safety, multi-strategy isolation, and NAV gate thresholds. | Confirmed parameter thresholds (5-min NAV window, access control roles). |
| **Deliverable 2** | Validate direct SODAX swap execution adapter and rebalancing slippage limits with DeFi builders. | 15+ logged testnet transactions showing seamless status transitions across chains. |
| **Deliverable …** |  |  |

**Detailed plan breakdown for this instaward** 

| Timeline  | Planned Activity   | Expected Outcome   | Tied to Deliverable  |
| :---- | :---- | :---- | :---- |
| **Week 1-2** | Conduct technical UX review sessions with Vietnam Web3 community builders in HCMC to refine Soroban vault interaction flows, NAV stale-pricing displays, and validate baseline Mainnet smoke test ($5–$10). | Validated wallet connection, finalized clear error UI/UX specs for the 5-min NAV threshold, and verified baseline mainnet execution. | Deliverable 1 & 2 |
| **Week 3-4** | Test multi-portfolio selection and admin creation UX; execute live Mainnet multi-portfolio smoke test ($5–$10) with live rebalance swaps; conduct walkthrough reviews with 5 beta testers. | 10+ verified on-chain transactions on Stellar Expert / SODAX Scan, completed evidence matrix, and 5 completed user feedback logs. | Deliverable 3 & 4 |
|  |  |  |  |

# **8\. Next-Step Alignment**

**8.1. Anticipated Next Step After Completion**

After this Instaward, the most likely next step is:

☐  Apply to SCF Build Award

☐  Continue development independently

☐  Apply for a follow-on Instaward (if eligible)

☐  Seek other ecosystem support (Stellar × CV Labs Accelerator, B2B wallet integration)

☐  Other

# **9\. Instawards Constraints Acknowledgement**

By submitting this SOW, the Builder acknowledges:

☐  This scope will be completed within 30 days or less.

☐  Instawards support execution, not open-ended exploration.

☐  A project may receive no more than two follow-on Instawards.

☐  Each Instaward is capped at $5,000.

☐  Total Instawards funding may not exceed $15,000.

# **10\. Submission Confirmation**

Once finalized, this Statement of Work will be submitted by the Ambassador Chapter Lead via the Instawards Airtable submission form for review and approval.