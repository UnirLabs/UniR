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
> **"Tokenization makes individual assets investable on-chain. UniR turns those assets into buyable, diversified portfolio strategies."**

UniR enables 1-click tokenized stock index investing directly on Stellar Soroban. Users deposit Stellar USDC to receive SEP-41 Index Shares across curated stock baskets (e.g. AAPL, NVDA, TSLA, SPY) sourced natively via SODAX's Stellar Asset Manager (`CCGF33A4CO6D...`), protected by an on-chain 5-minute NAV freshness gate.

The technical scope is organized into four core modules: (1) Soroban Multi-Strategy Vault & NAV Security Engine, (2) Direct SODAX Execution Adapter & Rebalancing Engine, (3) NestJS Keeper, NAV Oracle & Next.js Full-Stack Application, and (4) Stellar Mainnet Deployment with live small-capital smoke tests ($5–$10).

# **3\. Problem Statement & Objective**

| Problem Being Addressed | Tokenized stocks are accessible on Stellar via SODAX, but users face friction picking single stocks, managing trustlines, and executing separate swaps. Without automated rebalancing, static baskets suffer severe allocation drift over time. Stellar lacks a modular index protocol offering multiple selectable strategies and automated rebalancing with on-chain NAV safety. |
| :---- | :---- |
| **Objective for this Instaward** | Within 30 days, build, deploy, and demonstrate the UniR technical MVP natively on Stellar across four functional areas: <br>1. **Core Vault & Direct SODAX Execution:** 1-click USDC deposit to mint SEP-41 shares, 5-minute Ed25519 NAV freshness gate, and direct SODAX Asset Manager execution without hot wallets.<br>2. **Multi-Portfolio Strategy Engine:** Admin strategy management to create/configure 2+ distinct portfolios, and interactive strategy selection for users.<br>3. **Automated Rebalancing Engine:** Drift-based ($\Delta > 3\%-5\%$) and periodic rebalancing orchestrating multi-leg SODAX swaps with NAV conservation.<br>4. **Mainnet Verification & Smoke Tests:** End-to-end deployment and live smoke tests ($5–$10) validating issuance, live rebalancing, and redemption on Stellar Mainnet. |

# **4\. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1  In-Scope Deliverables**

| Deliverable |
| ----- |
| **1\. Soroban Multi-Strategy Vault & NAV Security Engine**  <br>Implement Soroban smart contracts for the index lifecycle: 1-click `deposit` pulling USDC SAC, SEP-41 Index Shares minting based on authenticated NAV, on-chain 5-minute NAV freshness gate with Ed25519 attestation, baseline uncredited tracking, and 1-click redemption tickets. Include multi-strategy registry architecture supporting 2+ distinct portfolios with isolated NAV accounting and separate SEP-41 share tokens, alongside Admin entrypoints (`create_strategy`, `update_target_weights`, `set_strategy_status`) with access controls. **Why this matters:** Establishes the foundational non-custodial vault and multi-strategy registry with tamper-proof NAV accounting. |
| **2\. Direct SODAX Execution Adapter & Rebalancing Engine**  <br>Implement direct contract call adapter to SODAX Stellar Asset Manager (`transfer`) via `env.authorize_as_current_contract` with mock and live modes, routing multi-leg swaps with distinct txHashes for SODAX Relayer compatibility. Implement on-chain `rebalance_strategy` entrypoint enforcing slippage limits, constituent weight bounds, and NAV conservation ($\text{NAV}_{post} \approx \text{NAV}_{pre}$ minus minimal swap friction). **Why this matters:** Eliminates cross-chain bridge risks by routing trades directly into native Stellar liquidity and enables automated rebalancing to prevent asset drift. |
| **3\. NestJS Keeper, NAV Oracle & Next.js Full-Stack Application**  <br>Build backend services: NestJS Keeper calculating real-time basket NAV from SODAX Oracle API / Pyth, issuing signed Ed25519 attestations, dispatching swap intents, and monitoring allocation drift ($\Delta = \|w_{current} - w_{target}\| > 3\%-5\%$) to trigger rebalancing. Build Next.js UI: Freighter wallet connection, multi-portfolio strategy selector (2+ strategies), target vs. actual weight visualizer (drift indicator), live NAV freshness countdown, deposit/redeem modals, and Admin strategy management portal. **Why this matters:** Delivers a seamless 1-click investor experience while automating oracle signing, drift tracking, and admin strategy controls. |
| **4\. Stellar Mainnet Deployment, Multi-Strategy Smoke Tests & Handover**  <br>Deploy Soroban vault, multi-portfolio registry, and rebalance contracts to Stellar Mainnet. Execute live smoke tests with small real capital ($5–$10 USDC) across two phases: (a) baseline smoke test on inaugural basket (AAPL, NVDA, TSLA, SPY) verifying 1-click deposit, share minting, SODAX swaps, and redemption; (b) multi-portfolio deposit and live rebalance swap sequence via SODAX, verifying NAV conservation on-chain. Collate Stellar Expert / SODAX Scan links, record Loom demo video, and publish documentation/runbook. **Why this matters:** Verifies production feasibility and end-to-end multi-portfolio rebalancing on Stellar Mainnet with verifiable on-chain proof. |
| **Out-of-Scope (Explicitly Not Included)** <br>Production mainnet scale with large TVL; legal, compliance, broker-dealer, KYC/AML, tax, or securities licensing; third-party smart-contract audit; cross-chain bridging (CCTP, LayerZero); high-frequency algorithmic trading (HFT), leverage, or external derivatives; mobile app; fiat on/off-ramp; market making or liquidity guarantees. |

**4.2  Deliverable-Aligned Budget Request** 

| Category | Amount | % | Description |
| :---- | ----: | ----: | ----- |
| **Soroban multi-strategy vault & NAV security engine** | 1500 | 30% | Deliverable 1: Core vault, SEP-41 shares, multi-strategy registry (2+ portfolios), Admin controls, Ed25519 NAV gate, unit tests. |
| **Direct SODAX execution adapter & rebalancing engine** | 1250 | 25% | Deliverable 2: Direct AssetManager caller, multi-leg swap router, on-chain rebalancing logic, slippage controls, mock/live adapters. |
| **NestJS keeper, NAV oracle & Next.js application** | 1250 | 25% | Deliverable 3: Real-time NAV signer, drift monitor, Next.js 1-click UI, multi-portfolio selector, admin portal, event indexer. |
| **Mainnet deployment, smoke tests ($5–$10) & handover** | 1000 | 20% | Deliverable 4: Stellar Mainnet deployment, baseline & rebalance smoke tests ($5–$10), video demo, docs, and runbook. |
| **TOTAL** | **5000** | **100%** |  |

# **5\. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| Week | Planned Work & Expected Output |
| :---- | :---- |
| **Week 1** | **Core Soroban Vault & SODAX Execution Adapter**<br>Scaffold Next.js, NestJS, and Soroban repositories. Implement Soroban core vault primitives: 1-click `deposit`, SEP-41 Index Shares, Ed25519 NAV verification, 5-minute freshness gate, baseline tracking, and redemption tickets. Build direct contract call adapter to SODAX Stellar Asset Manager (`transfer`) via `env.authorize_as_current_contract`. Implement NestJS Keeper with real-time NAV oracle and multi-leg swap dispatcher.<br>**Output:** Core vault contracts, SODAX adapter, and NestJS keeper passing unit and integration tests locally. |
| **Week 2** | **Next.js 1-Click UI & Baseline Mainnet Smoke Test ($5 \- $10)**<br>Connect Next.js frontend to Freighter wallet and Soroban RPC. Build 1-click UI: basket breakdown, NAV freshness countdown, deposit modal, and redemption tracker. Integrate frontend with NestJS Keeper for signed attestations. Deploy core vault to Stellar Mainnet and execute baseline smoke test ($5–$10 USDC across AAPL, NVDA, TSLA, SPY), verifying deposits, SODAX swaps, and redemptions.<br>**Output:** End-to-end working MVP deployed to Stellar Mainnet with verified transaction hashes on Stellar Expert and SODAX Scan. |
| **Week 3** | **Multi-Portfolio Strategy Engine & Admin Management (2+ Portfolios)**<br>Extend Soroban contracts to support 2 or more distinct strategies (e.g. *US Tech Leaders* and *US Broad Market Core*) with isolated NAV accounting and separate SEP-41 tokens. Implement Admin entrypoints (`create_strategy`, `update_target_weights`, `set_strategy_status`). Extend NestJS strategy catalog API. Build Next.js portfolio selector for users and Admin management panel for creating/updating strategies.<br>**Output:** Multi-portfolio smart contracts deployed, Admin management functional, and UI supporting strategy switching. |
| **Week 4** | **Automated Rebalancing Engine, Mainnet Smoke Test & Handover**<br>Implement on-chain `rebalance_strategy` entrypoint enforcing slippage limits and NAV conservation. Build NestJS drift keeper ($\Delta > 3\%-5\%$) and SODAX rebalance trade orchestrator. Add UI drift indicator and rebalance activity log. Deploy updated contracts to Stellar Mainnet, execute live multi-portfolio & rebalance smoke test ($5–$10), record Loom demo video, and publish documentation/runbook.<br>**Output:** Live multi-portfolio and rebalancing system on Stellar Mainnet, verified on-chain proofs, demo video, and final report. |

# **6\. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1  Planned Evidence to Be Submitted**

| Deliverable | Evidence type | Description |
| :---- | :---- | :---- |
| **Soroban multi-strategy vault & NAV security engine** | Source repository, contract IDs, automated test report | Reviewer can inspect vault contracts, SEP-41 share accounting, multi-strategy registry, admin strategy creation/update controls, Ed25519 5-min freshness gate, and unit tests. |
| **Direct SODAX execution adapter & rebalancing engine** | Source repository, integration test logs, SDK references | Reviewer can inspect direct SODAX AssetManager invocation, multi-leg swap router, on-chain rebalancing logic, slippage controls, and mock/live execution adapters. |
| **NestJS keeper, NAV oracle & Next.js application** | Live UI URL / screenshots, NestJS service logs, recorded demo | Reviewer can inspect real-time NAV oracle signer, drift monitor, Next.js 1-click UI, multi-portfolio selector (2+ strategies), and Admin strategy management portal. |
| **Mainnet deployment, multi-strategy smoke tests & handover** | Stellar Expert links, SODAX Scan links, demo video, runbook | Real on-chain proof: baseline $5–$10 deposit/swaps/redeem, multi-portfolio deposit, live SODAX rebalance swaps, and redemption settlement; recorded video walkthrough (< 5 mins). |
| **Documentation and handover** | Architecture diagram, README/runbook, video walkthrough | Documentation explaining multi-portfolio architecture, SODAX integration, rebalancing mechanics, deployed mainnet addresses, and demo video. |

**6.2  Evidence Verification Checklist (Ambassador Use)**

For each deliverable, the Ambassador Chapter Lead will assess whether evidence is present and sufficient.

| Deliverable | Present | Partial | Missing | Comments |
| :---- | ----- | ----- | ----- | :---- |
| Deliverable 1: Soroban Multi-Strategy Vault & NAV Security | ☐ | ☐ | ☐ |  |
| Deliverable 2: Direct SODAX Execution Adapter & Rebalancing | ☐ | ☐ | ☐ |  |
| Deliverable 3: NestJS Keeper & Next.js Application | ☐ | ☐ | ☐ |  |
| Deliverable 4: Mainnet Deployment, Smoke Tests & Handover | ☐ | ☐ | ☐ |  |

# **7\. Target Customer Profile**

**7.1 Customer Target**  
Describe detail target user that your project solving, must be specific about the type of users

| Customer Target |
| ----- |
| **Target Customer Profile Description** *(Who are you building for? \- Be specific.)* <br>**Primary Target:** Everyday Web3 & DeFi investors holding $500 – $10,000 in USDC on Stellar who want passive, diversified exposure to top-tier US equities without the friction of stock picking, portfolio rebalancing, or manual trade execution.<br>**Secondary Target:** Stellar-native fintechs, neobanks, and wallet providers (e.g., Beans, Decaf, Lobstr) looking to offer their retail users a turnkey "Save & Invest" equity index product directly inside their applications. <br><br>**Key Hypotheses Description** *(What are your core assumptions about the problem and your solution?)* |
| **Hypothesis 1 (Problem):** Individual tokenized stocks solve asset accessibility but fail to solve portfolio management: retail investors lack the time or tooling to construct and rebalance equity baskets on Stellar manually, leading to severe allocation drift.<br>**Hypothesis 2 (Solution):** Packaging proven investment methodologies into a choice of distinct thematic portfolio tokens on Stellar, supported by 1-click deposits, transparent NAV pricing, and automated rebalancing, drastically reduces barriers to entry and preserves target risk profiles.<br>**Hypothesis 3 (Execution & Trust):** Users prioritize a non-custodial, 1-click Stellar-native execution path where assets stay on Stellar, rather than navigating multi-chain bridge complexity. |

**7.2 Customer Discovery Activities**   
Describe detail target user that your project solving, must be specific about the type of users

| Customer Discovery Activities  |
| ----- |
| **Customer Discovery Activities** <br>1. Conduct structured qualitative interviews with 5 active Web3 investors and Stellar ecosystem participants within the Vietnam Web3 Builder community regarding demand for managed index products vs holding single stock tokens.<br>2. Distribute a targeted Google Form survey (~15 respondents) focused on willingness to invest in a diversified 1-click tokenized index fund vs managing multiple stock trustlines.<br>3. Gather technical feedback from local Soroban developers in HCMC on vault safety parameters, NAV freshness window tolerances, and 1-click user interaction patterns. |

**7.3 Key Learnings & Evidence**   
**7.3.1 Validated / Invalidated Assumptions**   
• **Validated:** Investors overwhelmingly prefer a single index token over individual stock picking: 80%+ of surveyed retail users want diversified exposure but avoid manual rebalancing.  
• **Validated:** Users demand a choice between distinct strategies (e.g. tech growth vs broad market) and value automated rebalancing to keep allocations aligned without manual trading friction.  
• **Validated:** Users strongly prefer a 1-click Stellar-native product where deposits and payouts remain in Stellar USDC, eliminating bridge delays or multiple signing steps.  
• **Validated:** A 5-minute NAV freshness threshold with Ed25519 Admin attestation is optimal for balancing oracle efficiency and front-running protection.  
• **Validated:** Live Mainnet smoke tests with small real capital ($5–$10) provide far higher credibility than synthetic testnet simulations.

**7.3.2 Supporting Evidence**  
Evidence should be clear, verifiable, and reviewable by the Ambassador Chapter Lead with minimal technical expertise.

| Evidence Type  | Description | Expected Outcome |
| :---- | :---- | :---- |
| **Loom recording of a product demo** | Walkthrough of Next.js UI, Freighter 1-click connection, portfolio selector, deposit flow, and redemption ticket settlement. | Clear, end-to-end recorded demonstration (< 5 mins). |
| **Prove user usages and feedback enhance** | User feedback from 5 local Web3 builders testing the UI and contract interaction. | Completed feedback log with UX improvements documented. |
| **Mainnet on-chain proof** | Stellar Expert and SODAX Scan links of the $5–$10 live smoke test transactions (deposits, rebalance swaps, redemption). | Verifiable transaction hashes for deposits, swaps, mint, and redemption. |
| **Customer experience optimization plan** | UX refinements implemented based on testing (e.g. 1-click confirmation, clear NAV countdown, drift indicators). | Documented changelog showing UX enhancements. |
| **Other** | Open-source GitHub repository with automated test reports and architectural runbook. | Public GitHub repository with clear instructions. |

**7.4 Planned Customer Development Activities**   
Note: Focus on customer development

**Overall Plan**   
*This is the plan for all of your instawards* 

| Deliverable  | Planned Activity   | Expected Outcome   |
| :---- | :---- | :---- |
| **Deliverable 1** | Interview 5 Soroban developers on vault safety, multi-strategy isolation, and NAV gate thresholds. | Confirmed 5-min NAV window and security parameters. |
| **Deliverable 2** | Validate direct SODAX swap execution adapter and rebalancing slippage limits with DeFi builders. | Validated direct contract execution and safe slippage bounds. |
| **Deliverable 3** | Conduct closed UX review sessions with local Web3 investors testing the Next.js 1-click UI, multi-portfolio selector, and admin portal. | Validated UI flow with zero user confusion during portfolio switching and admin setup. |
| **Deliverable 4** | Execute live Mainnet smoke tests (baseline & rebalancing), sharing verifiable on-chain links with community testers. | Verified on-chain transactions, rebalance swap proofs, and qualitative feedback from early adopters. |

**Detailed plan breakdown for this instaward** 

| Timeline  | Planned Activity   | Expected Outcome   | Tied to Deliverable  |
| :---- | :---- | :---- | :---- |
| **Week 1-2** | Conduct technical UX review sessions with Vietnam Web3 community builders in HCMC to refine Soroban vault interaction flows, NAV stale-pricing displays, and validate baseline Mainnet smoke test ($5–$10). | Validated wallet connection, finalized clear error UI/UX specs for the 5-min NAV threshold, and verified baseline mainnet execution. | Deliverable 1 & 2 |
| **Week 3-4** | Test multi-portfolio selection and admin creation UX; execute live Mainnet multi-portfolio smoke test ($5–$10) with live rebalance swaps; conduct walkthrough reviews with 5 beta testers. | 10+ verified on-chain transactions on Stellar Expert / SODAX Scan, completed evidence matrix, and 5 completed user feedback logs. | Deliverable 3 & 4 |

# **8\. Next-Step Alignment**

**8.1. Anticipated Next Step After Completion**

After this Instaward, the most likely next step is:

☑  Apply to SCF Build Award (to scale from MVP to automated multi-strategy rebalancing vaults, institutional UI, and retail fintech integration)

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
