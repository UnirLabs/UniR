> **Archived — SOW 1 (26 Oct–24 Nov 2026), closed 2026-12-03.** Verbatim copy of the approved Statement of Work (previously `docs/sow_unir.docx.md`). Evidence: [SOW 1 handover](README.md).

**INSTAWARD \- STATEMENT OF WORK**

**30-Day Scoped Engagement**

# **1\. Project & Team Information**

| Project Name                    | UniR                                                     |
| :------------------------------ | :------------------------------------------------------- |
| **Builder / Team Name**         | Zen Nguyen                                               |
| **Primary Contact**             | duyn.38817@gmail.com                                     |
| **Project’s Github**            | https://github.com/UnirLabs                              |
| **Ambassador Chapter**          | Vietnam                                                  |
| **Ambassador Chapter Lead**     | Tiffany Hoang                                            |
| **Date Submitted**              |                                                          |
| **Suggested Sprint Start Date** |                                                          |
| **Wallet address**              | GCQJRXZMMMJ3COCIN7MG23OJYRCN7QQV62K5JAZOSCK6PJAMY4H5GS3B |

# **2\. Instawards Overview & Intent**

**2.1 Instawards Purpose (for Builder Context)**  
_"Tokenization makes individual assets investable on-chain. UniR turns those assets into a buyable investment strategy."_

While tokenized stocks (Apple, Nvidia, Tesla) enable access to single equities on-chain, an investor holding $1,000 or $10,000 still faces analysis paralysis: what to buy and how to allocate. UniR turns proven investment methodologies (e.g. Equal-Weight US Market Leaders) into executable, 1-click index tokens directly on Stellar Soroban.

Completion is verifiable through deployed Soroban smart contracts, automated test suites, and end-to-end Stellar Testnet smoke tests with verifiable Stellar Expert references.

# **3\. Problem Statement & Objective**

| Problem Being Addressed          | Tokenized stocks are actively expanding onto Stellar, highlighted by recent ecosystem milestones such as SODAX making 13 Robinhood tokenized stock assets (including AAPL, NVDA, TSLA, SPY) accessible across the network. However, as individual stock tokens enter the ecosystem, investors face heavy friction: picking single stocks, calculating portfolio allocations, managing multiple trustlines, and executing separate swaps. Stellar currently lacks an index protocol that enables instant 1-click investment into a tokenized equity basket with automated on-chain NAV calculation and native trade execution.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Objective for this Instaward** | **1. How UniR Works (End-to-End Protocol Flow):**<br>**1-Click USDC Deposit** → **On-Chain NAV Pricing** (Pyth Oracle) → **Instant SEP-41 Index Minting** → **Automated Basket Execution** (SODAX via Keeper) → **Burn-to-Redeem**.<br>UniR packages fragmented tokenized stocks on Stellar into a non-custodial, 1-click buyable index strategy with instant share issuance and zero bridge risks.<br><br>**2. 30-Day Instaward Scope & System Roles:**<br>Deliver and demonstrate the complete technical MVP on Stellar across 4 functional layers:<br>• **Core Vault & Instant Minting (Soroban):** _Tokenization Layer_ — Manages non-custodial USDC deposits, SEP-41 index share accounting, and instant mint/burn mechanisms.<br>• **Pyth Oracle & Mock Feeds:** _Valuation Engine_ — Implements Pyth Stellar consumer patterns for real-time, manipulation-resistant on-chain basket NAV pricing.<br>• **SODAX Adapter & Mock Execution:** _Execution Layer_ — Implements Mock SODAX contract for testnet to automate constituent swaps via SODAX Asset Manager interface.<br>• **Next.js UI & Testnet Smoke Tests:** _Validation & UX Layer_ — Provides a 1-click investor interface and proves full end-to-end execution on Stellar Testnet with verifiable on-chain proof (Stellar Expert). |

# **4\. Scope of Work (30-Day Deliverables)**

**Important guidance:** This scope must be achievable within **30 calendar days**. If the work feels larger, it should be reduced or split into more achievable phases.

**4.1 In-Scope Deliverables**

| Deliverable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1\. Soroban Vault & Pyth Oracle Integration** Implement Soroban smart contracts for the index lifecycle: 1-click deposit pulling USDC via SAC, instant SEP-41 Index Shares minting based on on-chain NAV, and redemption. Implement a Mock Pyth oracle contract (mirroring Pyth's Stellar consumer interface) to provide price feeds for tokenized equities (AAPL, NVDA, TSLA, SPY) and compute basket NAV directly on-chain during deposit. **Why this matters:** Establishes non-custodial, instant share issuance powered by transparent on-chain oracle pricing without requiring users to wait for off-chain attestation. |
| **2\. SODAX Execution Adapter & Keeper Swap Dispatcher** Implement a Mock SODAX contract (mirroring SODAX Stellar Asset Manager interface) for testnet since SODAX lacks testnet support, alongside a direct contract call adapter (transfer via env.authorize\_as\_current\_contract). Build a lightweight NestJS Keeper whose sole role is monitoring vault deposits and dispatching multi-leg swap intents to purchase basket constituents. **Why this matters:** Enables end-to-end testnet execution via Mock SODAX while eliminating cross-chain bridge risks and delegating execution to an automated keeper.             |
| **3\. Next.js 1-Click Investor Application** Build full-stack Next.js web application: Freighter wallet connection, Soroban RPC integration, real-time basket NAV and constituent breakdown visualizer, 1-click deposit modal with instant share minting, redemption interface, and swap intent execution tracking. **Why this matters:** Delivers a seamless, transparent 1-click investor experience for acquiring and redeeming index tokens on Stellar.                                                                                                                                                                      |
| **4\. Stellar Testnet Deployment, Smoke Tests & Handover** Deploy Soroban vault, Mock Pyth oracle, and Mock SODAX adapter to Stellar Testnet. Execute end-to-end smoke tests verifying 1-click deposit, instant share minting, swap dispatch, and redemption settlement. Collate Stellar Expert testnet links, record Loom demo video (\< 5 mins), and publish documentation/runbook. **Why this matters:** Verifies technical feasibility and the complete end-to-end index lifecycle on Stellar Testnet with verifiable on-chain proof.                                                                                        |
| **Out-of-Scope (Explicitly Not Included)** Mainnet deployment or production launch with real TVL; legal, compliance, broker-dealer, KYC/AML, tax, or securities licensing; third-party smart-contract audit; mobile app; fiat on/off-ramp; market making or liquidity guarantees.                                                                                                                                                                                                                                                                                                                                                |

**4.2 Deliverable-Aligned Budget Request**

| Category                                        |   Amount |        % | Description                                                                                                                     |
| :---------------------------------------------- | -------: | -------: | :------------------------------------------------------------------------------------------------------------------------------ |
| **Soroban vault & Pyth oracle integration**     |     1500 |      30% | Deliverable 1: Core vault, SEP-41 shares, instant minting, Mock Pyth oracle contract, on-chain NAV calculation, unit tests.     |
| **SODAX execution adapter & keeper dispatcher** |     1250 |      25% | Deliverable 2: Mock SODAX contract (testnet), execution adapter, NestJS Keeper swap intent dispatcher.                          |
| **Next.js 1-click investor application**        |     1250 |      25% | Deliverable 3: Next.js 1-click UI, Freighter wallet integration, basket & NAV visualizer, deposit/redeem modals, swap tracking. |
| **Testnet deployment, smoke tests & demo**      |     1000 |      20% | Deliverable 4: Stellar Testnet deployment, end-to-end smoke tests, video demo, docs, and runbook.                               |
| **TOTAL**                                       | **5000** | **100%** |                                                                                                                                 |

#

# **5\. 30-Day Execution Plan & Timeline**

**5.1 Weekly Breakdown**

| Week       | Planned Work & Expected Output                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Week 1** | **Soroban Core Vault & Mock Pyth Oracle Integration** Scaffold Next.js, NestJS, and Soroban repositories. Implement core vault contract primitives: 1-click USDC deposit via SAC, instant SEP-41 Index Shares minting, and redemption logic. Implement Mock Pyth oracle contract adhering to Pyth's Stellar consumer interface (`verify_update` / price reading) for tokenized equities (AAPL, NVDA, TSLA, SPY). Integrate on-chain basket NAV calculation into the deposit flow. **Output:** Core vault and Mock Pyth contracts with instant NAV-based minting passing unit and integration tests locally. |
| **Week 2** | **Mock SODAX Contract & Execution Adapter** Implement Mock SODAX contract (mirroring SODAX Asset Manager) for testnet and direct contract call adapter (transfer via env.authorize\_as\_current\_contract). Build NestJS Keeper service focused on listening to on-chain deposit events and dispatching multi-leg swap intents to purchase underlying basket assets. **Output:** Mock SODAX contract, execution adapter, and Keeper swap dispatcher tested and verified on testnet.                                                                                                                         |
| **Week 3** | **Next.js 1-Click Investor Application** Build Next.js frontend with Freighter wallet connection and Soroban RPC integration. Implement 1-click investor interface: basket constituent breakdown, real-time NAV display, deposit modal with instant share minting confirmation, and redemption interface. Connect frontend to track Keeper swap execution status. **Output:** Functional Next.js web application interacting with deployed testnet contracts and Keeper service.                                                                                                                            |
| **Week 4** | **Stellar Testnet Deployment, Smoke Tests & Handover** Deploy Soroban core vault, Mock Pyth oracle, and Mock SODAX adapter to Stellar Testnet. Execute end-to-end smoke tests verifying deposits, instant share minting via on-chain NAV, swap dispatch, and redemption. Collate Stellar Expert testnet verification links, record Loom demo video (\< 5 mins), and publish documentation/runbook. **Output:** Deployed MVP on Stellar Testnet, verified on-chain transactions, demo video, and final documentation.                                                                                        |

# **6\. Evidence of Completion (Required)**

**Important guidance:** Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead **with minimal technical expertise**.

**6.1 Planned Evidence to Be Submitted**

| Deliverable                                     | Evidence type                                            | Description                                                                                                                                |
| :---------------------------------------------- | :------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **Soroban vault & Pyth oracle integration**     | Source repository, contract IDs, automated test report   | Reviewer can inspect core vault contracts, SEP-41 share accounting, Mock Pyth oracle contract, on-chain NAV calculation, and unit tests.   |
| **SODAX execution adapter & keeper dispatcher** | Source repository, integration test logs, SDK references | Reviewer can inspect Mock SODAX contract (testnet), execution adapter, and NestJS Keeper swap intent dispatcher logs.                      |
| **Next.js 1-click investor application**        | Live UI URL / screenshots, recorded walkthrough          | Reviewer can inspect Next.js 1-click UI, Freighter wallet connection, basket NAV breakdown, and deposit/redeem flows.                      |
| **Testnet deployment, smoke tests & handover**  | Stellar Expert testnet links, demo video, runbook        | On-chain testnet proof: deposit, instant share issuance, swap dispatch, and redemption settlement; recorded video walkthrough (\< 5 mins). |
| **Documentation and handover**                  | Architecture diagram, README/runbook, video walkthrough  | Documentation explaining vault architecture, Mock Pyth & Mock SODAX integration, deployed testnet contract addresses, and demo video.      |

**6.2 Evidence Verification Checklist (Ambassador Use)**

For each deliverable, the Ambassador Chapter Lead will assess whether evidence is present and sufficient.

| Deliverable   | Present | Partial | Missing | Comments |
| :------------ | ------- | ------- | ------- | :------- |
| Deliverable 1 | ☐       | ☐       | ☐       |          |
| Deliverable 2 | ☐       | ☐       | ☐       |          |
| Deliverable 3 | ☐       | ☐       | ☐       |          |
| Deliverable 4 | ☐       | ☐       | ☐       |          |

# **7\. Target Customer Profile**

**7.1 Customer Target**  
Describe detail target user that your project solving, must be specific about the type of users

| Customer Target                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Target Customer Profile Description** _(Who are you building for? \- Be specific.)_ **Primary Target:** Everyday Web3 & DeFi investors holding $500 – $10,000 in USDC on Stellar who want passive, diversified exposure to top-tier US equities without the friction of stock picking, manual calculations, or separate trade execution. **Secondary Target:** Stellar-native fintechs, neobanks, and wallet providers (e.g., Beans, Decaf, Lobstr) looking to offer their retail users a turnkey "Save & Invest" equity index product directly inside their applications. **Key Hypotheses Description** _(What are your core assumptions about the problem and your solution?)_ |
| **Hypothesis 1 (Problem):** Individual tokenized stocks solve asset accessibility but fail to solve basket investing: retail investors lack the time or tooling to construct and manage equity baskets on Stellar manually. **Hypothesis 2 (Solution):** Packaging proven investment methodologies into a turnkey index token on Stellar, supported by 1-click deposits, transparent on-chain NAV pricing, and direct native execution, drastically reduces barriers to entry. **Hypothesis 3 (UX)**: Users prioritize a non-custodial, 1-click Stellar-native execution path where assets stay on Stellar, rather than navigating multi-chain bridge complexity.                   |

**7.2 Customer Discovery Activities**  
Describe detail target user that your project solving, must be specific about the type of users

| Customer Discovery Activities                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Customer Discovery Activities** _Describe how your team shape type of users using your project, include the research, evidence (interviews, survey, etc) Conducte structured qualitative interviews with 5 active Web3 investors and Solana/Stellar ecosystem participants within the Vietnam Web3 Builder community. Distribute a targeted Google Form survey (\~15 respondents) focused on cross-chain asset management friction and demand for Stellar-native index products._  |

**7.3 Key Learnings & Evidence**  
**7.3.1 Validated / Invalidated Assumptions**  
**Note:** Summarize what has been confirmed or disproven through the discovery activities above.

**7.3.2 Supporting Evidence**  
Evidence should be clear, verifiable, and reviewable by the Ambassador Chapter Lead with minimal technical expertise.

| Evidence Type                                                                                                                                                                                                                                           | Description | Expected Outcome |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------- | :--------------- |
| **Loom recording of a product demo**                                                                                                                                                                                                                    |             |                  |
| **Prove user usages and feedback enhance** _\- Data records show that user actively use your product (database of transactions, volume, etc.), besides must have the form for user to feedback about product \- Real life usage (link video demo, etc)_ |             |                  |
| **Google Analytics or website traffic report**                                                                                                                                                                                                          |             |                  |
| **Customer experience optimization plan** _\- You can list down evidence based on user experience that you have improved. Such as: 1st week: cut off user fee 20%2nd week: speed up trx 1s 3rd week: beta test users etc._                              |             |                  |
| **Other** _Other metrics related to develop your user base_                                                                                                                                                                                             |             |                  |

**7.4 Planned Customer Development Activities**  
Note: Focus on customer development

**Overall Plan**  
_This is the plan for all of your instawards_

| Deliverable       | Planned Activity                                                                                            | Expected Outcome                                                                   |
| :---------------- | :---------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| **Deliverable 1** | Interview 5 Soroban developers on vault safety, Mock Pyth oracle integration, and on-chain NAV calculation. | Validated contract architecture, NAV math precision, and oracle consumer patterns. |
| **Deliverable 2** | Validate Mock SODAX swap execution adapter and keeper swap dispatching with DeFi builders on testnet.       | 15+ logged testnet transactions showing seamless swap intent execution.            |
| **Deliverable …** |                                                                                                             |                                                                                    |

**Detailed plan breakdown for this instaward**

| Timeline     | Planned Activity                                                                                                                                                                       | Expected Outcome                                                                                            | Tied to Deliverable |
| :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :------------------ |
| **Week 1-2** | Conduct technical review sessions with Vietnam Web3 community builders in HCMC to evaluate Soroban vault architecture, Mock Pyth oracle NAV pricing, and Mock SODAX execution adapter. | Validated contract interfaces, confirmed NAV calculation accuracy, and tested swap dispatching on testnet.  | Deliverable 1 & 2   |
| **Week 3-4** | Test Next.js 1-click UI with beta users; execute Testnet smoke tests verifying deposit, instant minting, and redemption; conduct walkthrough reviews with 5 testers.                   | Verified on-chain transactions on Stellar Expert (testnet), completed demo video, and 5 user feedback logs. | Deliverable 3 & 4   |
|              |                                                                                                                                                                                        |                                                                                                             |                     |

# **8\. Next-Step Alignment**

**8.1. Anticipated Next Step After Completion**

After this Instaward, the most likely next step is:

☐ Apply to SCF Build Award

☐ Continue development independently

☐ Apply for a follow-on Instaward (if eligible)

☐ Seek other ecosystem support (Stellar × CV Labs Accelerator, B2B wallet integration)

☐ Other

# **9\. Instawards Constraints Acknowledgement**

By submitting this SOW, the Builder acknowledges:

☐ This scope will be completed within 30 days or less.

☐ Instawards support execution, not open-ended exploration.

☐ A project may receive no more than two follow-on Instawards.

☐ Each Instaward is capped at $5,000.

☐ Total Instawards funding may not exceed $15,000.

# **10\. Submission Confirmation**

Once finalized, this Statement of Work will be submitted by the Ambassador Chapter Lead via the Instawards Airtable submission form for review and approval.
