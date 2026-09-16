**INSTAWARD \- STATEMENT OF WORK**

**30-Day Scoped Engagement**

# **1\. Project & Team Information**

| Project Name | UniR |
| :---- | :---- |
| **Builder / Team Name** |  |
| **Primary Contact** |  |
| **Project’s Github** |  |
| **Ambassador Chapter** | Vietnam |
| **Ambassador Chapter Lead** | Tiffany Hoang |
| **Date Submitted** |  |
| **Suggested Sprint Start Date** |  |
| **Wallet address** |  |

# **2\. Instawards Overview & Intent**

**2.1 Instawards Purpose (for Builder Context)**  
This milestone accelerates the realization of UniR’s vision, funding a high-impact, 30-day technical sprint to architect the foundational bridge between Stellar’s robust liquidity and tokenized real-world assets. Our objective is to materialize a seamless, user-centric issuance and redemption layer that sets a new standard for on-chain index products.

Completion is verifiable through deployed test contracts, source code, automated tests, transaction/message references, and an end-to-end walkthrough.

# **3\. Problem Statement & Objective**

| Problem Being Addressed | Tokenized stocks may be available across chains and platforms, but an investor must still select assets, calculate allocations, execute trades, rebalance, and track portfolio value. There is no simple Stellar-native product that accepts USDC, gives the user one portfolio/index token, and transparently represents an off-chain/other-chain stock-token basket. |
| :---- | :---- |
| **Objective for this Instaward** | Engineering a high-performance, secure technical MVP that serves as a benchmark for on-chain index products. We are building a sophisticated integration connecting Stellar liquidity with off-chain asset baskets via CCTP and LayerZero, rigorously enforced by a 5-minute Net Value Asset (NAV) freshness protocol. |

# **4\. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1  In-Scope Deliverables**

| Deliverable |
| ----- |
| **1\. Hardened Stellar Vault & NAV Security Architecture**  Implement and test Soroban contracts for the Stellar index-token/vault flow: accept Stellar USDC, calculate shares from the last accepted strategy NAV, mint/burn only through authorized flows, store NAV updates, and create withdrawal tickets. In weeks 1–2 this serves one Solana strategy; in weeks 3–4 it is extended for two and then multiple strategy IDs. Minting and withdrawal-ticket creation must fail when the latest NAV pricing timestamp for the selected strategy is older than **5 minutes**. Include role-based administration, pause capability, event emission, and tests for stale NAV, replayed NAV, invalid caller, and share-accounting cases.  **Why this matters:** it gives users a transparent, on-chain representation of the strategy and prevents mint/redeem actions against stale pricing. |
| **2\. Strategic Solana Integration & Asset Accounting**  Implement the Solana/Robinhood program/state for one approved stock-token basket and its target weights. It must track strategy assets, USDC, shares/accounting inputs, and produce the portfolio value used for NAV. Provide an execution adapter for purchasing and selling the agreed Solana/Robinhood stock token(s) with USDC, plus test/devnet integration or a deterministic mock where the venue/token issuer is not available in the environment. **Why this matters:** the Stellar index token must correspond to a measurable underlying basket rather than an untracked balance. |
| **3\. Cross-Chain Orchestration & MVP Application**  Build the NestJS orchestration services, Next.js UI, CCTP Stellar↔Solana/Robinhood flow, and LayerZero NAV update path. Demonstrate the deposit and withdrawal state machines below, show bridge/trade/message transaction references, and expose NAV timestamp, portfolio status, and withdrawal-ticket status in the UI. Implement the Solidity LayerZero message adapter/reference contract and shared payload tests. **Why this matters:** this connects the Stellar user experience to the Solana strategy while retaining an auditable operational trail. |
|  **Out-of-Scope (Explicitly Not Included)** Production mainnet launch or custody of customer funds; legal, compliance, broker-dealer, KYC/AML, tax, or securities work; audit/certification; Robinhood trading integration; support for a second strategy or multiple strategies; automated periodic rebalancing beyond the one demonstrated basket; mobile app; fiat on/off-ramp; market making/liquidity guarantees; and an EVM asset-settlement route. These require follow-on scope and, in several cases, external partner approvals. |
|  |

**4.2  Deliverable-Aligned Budget Request** 

| Category | Amount | % | Description |
| :---- | ----: | ----: | ----- |
| **Soroban vault, index token, and tests** | 1500 | 30% | Deliverable 1: Stellar vault, NAV gate, ticket lifecycle, access controls, tests. |
| **Solana program and execution adapter** | 1250 | 25% | Deliverable 2: one basket state/accounting, trade adapter, NAV source. |
| **CCTP and LayerZero integration** | 1000 | 20% | Deliverable 3: settlement state machine, message schema/receiver/emitter, Solidity adapter. |
| **Next.js and NestJS MVP** | 750 | 15% | Deliverable 4: user workflows, operator services, indexer, observability. |
| **QA, deployment documentation, and demo** | 500 | 10% | Acceptance testing, testnet evidence, handover documentation. |
| **TOTAL** | **5000** | **100%** |  |

# 

# **5\. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| Week | Planned Work & Expected Output |
| :---- | :---- |
| **Week 1** | Finalize the first strategy’s basket, allocation rules, NAV formula, Solana→Stellar LayerZero payload, CCTP state machine, roles, and error conditions. Scaffold Next.js/NestJS, Soroban, Solana, and Solidity repositories. Implement Soroban token/vault primitives and one Solana strategy state.  **Output:** technical design, local/test environment, contract interfaces, initial automated tests. |
| **Week 2** | Complete the first strategy’s deposit and redemption-ticket flows: Stellar USDC/index-token issue, CCTP Stellar→Solana settlement, Solana stock-token purchase/accounting, and Solana-oracle→Stellar NAV update. Enforce the five-minute NAV gate. **Output:** one end-to-end strategy MVP on supported test environments, including deposit, NAV update, and withdrawal-ticket demonstration. |
| **Week 3** | Add and validate a second strategy; refactor Solana, Soroban, NestJS, and UI configuration to be strategy-aware. Build the Robinhood connector’s Stellar-originated funding/settlement state machine, trade interface, portfolio/NAV retrieval, and Robinhood→Stellar message adapter. **Output:** two selectable strategies and a demonstrable Robinhood integration path (sandbox/mock if required by partner availability). |
| **Week 4** | Generalize from two strategies to multiple strategy configurations; complete Robinhood and Solana withdrawal reconciliation, operator monitoring, tests, failure recovery, deployment documentation, and end-to-end demo. **Output:** multi-strategy source repository, test results, deployed test addresses/transaction references, technical runbook, and recorded demo. |

# **6\. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1  Planned Evidence to Be Submitted**

| Deliverable | Evidence type | Description |
| :---- | :---- | :---- |
| **Stellar index vault and NAV controls** | Source repository, Soroban contract IDs, automated-test report, transaction links | Comprehensive Demonstration of System Integrity: Reviewer can inspect the index-token/vault contract, NAV update events, stale-NAV rejection test, mint transaction, and withdrawal-ticket creation transaction. |
| **Solana strategies and multi-strategy configuration** | Source repository, program ID, test/devnet transaction links, portfolio-state screenshot/export | Reviewer can inspect the first and second configured baskets, strategy IDs, USDC/asset accounting, NAV input/output, and a purchase/sale execution or deterministic test adapter result. |
| **CCTP, LayerZero, and application MVP** | Recorded walkthrough, UI URL/screenshots, source/destination transaction links, Circle attestation references where available, LayerZero message/transaction reference | Walkthrough shows first-strategy deposit, Stellar-to-Solana settlement tracking, NAV freshness indicator/update, token mint, redemption ticket, Solana sale, return settlement, and payout status. |
| **Robinhood connector** | Recorded walkthrough, API/sandbox logs or mock-adapter evidence, Stellar funding/settlement references, Robinhood portfolio/NAV message reference | Walkthrough shows a Robinhood-targeted strategy’s funding state, buy/sell instruction lifecycle, portfolio valuation, and Robinhood→Stellar NAV update. It identifies whether evidence uses a partner-approved live/sandbox API or deterministic mock. |
| **Documentation and handover** | Architecture diagram, README/runbook, known-limitations and threat-assumptions document | Explains trust boundaries, operator responsibilities, deployed addresses, environment configuration, recovery procedures, partner-dependent Robinhood constraints, and the explicit non-production limitations. |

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
| **Target Customer ProfileDescription** *(Who are you building for? \- Be specific.)* **Primary Target:** Web3/DeFi Investors holding USDC on Stellar who want exposure to diversified tokenized stock/RWA baskets without manually managing cross-chain bridging, asset selection, or portfolio rebalancing. **Secondary Target:** Cross-chain crypto users (Stellar & Solana/Robinhood) looking for automated, transparent on-chain index tokens protected by real-time NAV freshness guards**Key Hypotheses Description** *(What are your core assumptions about the problem and your solution?)* |
| **Hypothesis 1 (Problem):** While investors on Stellar seek exposure to yield-bearing real-world assets and structured equities, they encounter significant execution friction-navigating complex cross-chain bridging, manually rebalancing asset baskets, managing Solana/Robinhood venue trades, and monitoring overall portfolio performance. **Hypothesis 2 (Solution):** Deploying a Soroban-based index token that accepts native USDC while strictly enforcing a **5-minute Net Value Asset (NAV) freshness protocol** establishes a secure, transparent technical framework for user deposits. **Hypothesis 3 (UX)**:During early validation, target participants emphasized that automated execution mechanisms and auditable transparent state updates take precedence over multi-basket capabilities. |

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
| **Deliverable 1** | Interview 5 Soroban developers and DeFi users on vault safety & NAV gate parameters. | Confirmed parameter thresholds (5-min NAV window, access control roles). |
| **Deliverable 2** | Run closed-beta user testing campaign for cross-chain settlement (CCTP & LayerZero). | 15+ logged testnet transactions showing seamless status transitions across chains. |
| **Deliverable …** |  |  |

**Detailed plan breakdown for this instaward** 

| Timeline  | Planned Activity   | Expected Outcome   | Tied to Deliverable  |
| :---- | :---- | :---- | :---- |
| **Week 1-2** | Conduct 5 technical UX review sessions with Vietnam Web3 community builders ( Stellar developers in HCMC) to refine Soroban vault interaction flows and NAV stale-pricing error displays. | Validated wallet-connection flow, finalized clear error UI/UX specs when NAV exceeds the 5-minute threshold, and zero contract execution confusion. | Deliverable 1 |
| **Week 3-4** | Launch a closed testnet beta campaign with 10–15 active local Web3 users in Vietnam to execute end-to-end deposit, bridge, and withdrawal ticket flows. | 15+ verified testnet transaction runs, complete evidence matrix, 10+ completed user feedback forms | Deliverable 2 |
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