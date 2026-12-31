# Mission 03 - Institutional Markets: Evaluation Pool Material

**Intent:** `MACRO_ECONOMIC_INDICATOR_GENERAL`
**Canonical indicator:** World Bank WDI `SL.UEM.TOTL.ZS` - Unemployment, total (% of total labor force) (modeled ILO estimate)
**Build status:** Local material generated and validated (**QA PASS**). The builder itself never signs or uploads.
**Live eval-pool status:** **Admitted: 40/40** (submitter `0xd109a7b307DED97b302A7db280c21ebaC5C0C008`; verified `2026-12-31T09:25:12.289Z`).
**Telegraph MCP receipt:** `telegraph_ask` succeeded on Ethereum Sepolia - **$0.01** paid, answer **3.638%** from `nightshift-macro` (see `evidence/mcp_macro_receipt.json`).
**World Bank API lastupdated:** 2026-12-16

## Files

| File | Purpose |
| --- | --- |
| `scripts/build_macro_eval_pool.mjs` | Deterministic builder: fetches live World Bank API v2 records, formats rows, runs pre-flight QA, writes data, manifest and this README. Zero npm dependencies. |
| `scripts/upload_evalpool.mjs` | Reusable signing/upload helper. Default mode is prepare-only (no key read, no network). `--send` signs with `PRIVATE_KEY` from the environment and uploads; `--check` queries `/api/evalpool/submissions/mine`. |
| `scripts/fetch_evalpool_status.mjs` | Read-only live verifier: queries `submissions/mine` and `status`, checks for 40 unique admitted rows, and writes `evidence/evalpool_live_status.json`. |
| `data/pilot_5.jsonl` | First 5 verified `preference_pair` rows (USA, DEU, JPN, GBR, CAN) for a pilot upload. |
| `data/macro_eval_40.jsonl` | All 40 verified `preference_pair` rows. |
| `evidence/dataset_manifest.json` | Per-row hashes, source URLs, API `lastupdated` dates, file hashes and the complete QA summary. |
| `evidence/evalpool_live_status.json` | Raw live `submissions/mine` and `status` responses, summary, and all admitted row hashes / case IDs. |
| `evidence/mcp_macro_receipt.json` | Sanitized `telegraph_ask` receipt: answer, provider, signal hash, receipt hash, cost, network and UTC timestamp. |
| `LICENSE` | MIT license. |
| `README.md` | This document. |

## Live eval-pool status

Verified directly from the live Telegraph devnode at `2026-12-31T09:25:12.289Z` using the read-only `submissions/mine` and `status` endpoints.

| Field | Live result |
| --- | --- |
| Submitter | `0xd109a7b307DED97b302A7db280c21ebaC5C0C008` |
| **Admitted** | **40/40** (`admitted=40`) |
| Provenance class | `attested` x 40 |
| Quality rules | `evalpool-quality-v2` x 40 |
| Unique node `row_hash` / `case_id` | 40 / 40 |
| Current epoch / active snapshot epoch | 317 / 312 |
| Active snapshot corpus | `487457dab416c6d63b5cec3f45689d88cfee647670c3b5094c4b382b903bbb21` |
| Active snapshot | 3551 rows from 27 submitters, published `2026-12-30T16:09:13.73733Z` |
| Pool by state | admitted=40, eligible=3551, quarantine=2916, rejected=1400, superseded=156 |
| Pool submitters / eligible | 29 / 27 |
| Truth sources | 11 active sources from 8 submitters |

Row hashes summary (node-assigned `row_hash`, full 40-row list with matching `case_id` values in `evidence/evalpool_live_status.json`):

- First admitted row: `b4207b8c6e6eb61df7bf9e83d410500960c732370071f60daea41c60bfe695d9` (case `6305a8cccb4bc03e683fd324816920d11ba1bde2407ed84485a8a158b81d9256`)
- Last admitted row: `ef7851deb8d0382f30b89ffee174e6ee0b9924ca19722c28b493c2b8d8adee89` (case `13da22ae28765ad39efe10c02eb8dee6a83a740f00b490b1b65e19e35c7f49e7`)
- All 40 rows are unique by `row_hash` and by `case_id`; status breakdown: {"admitted":40}.

> The node `row_hash` is assigned by the eval-pool node and is distinct from the local JSONL line SHA-256 values recorded in `evidence/dataset_manifest.json`; both sets are kept so the uploaded bytes and the admitted node records can be audited separately.

The active snapshot is from activation epoch 312; rows admitted on 2026-12-31 are expected to become eligible at the next epoch freeze.

## Telegraph MCP ask receipt (sanitized)

| Field | Value |
| --- | --- |
| Status | **SUCCEEDED** |
| Tool | `telegraph_ask` |
| Intent | `MACRO_ECONOMIC_INDICATOR_GENERAL` |
| Request | `indicator=unemployment rate`, `country=USA`, `year=2023` |
| Answer | **3.638%** - The unemployment rate of United States was 3.64 % of labor force in 2023. Source: World Bank SL.UEM.TOTL.ZS for 2023. |
| Provider / miner slug | Nightshift Macro Indicators (World Bank annual series, keyless) (`nightshift-macro`, miner ID `7363`) |
| Network | Ethereum Sepolia (chain ID 11155111) |
| Cost | **$0.01** (10000 μUSDC) |
| Rail / epoch | `escrow` / 317 |
| Signal hash | `0x6f5994ac373189bed8e5ff062083dac2d9bee8e7c72921b960fb5d755c80ea01` |
| Receipt hash | `0xdab293e947833ad5fff77637b67c2b14518a852f4197f8fa3e8247ba1323d636` |
| Timestamp (UTC) | `2026-12-31T09:38:34.123747357Z` |

The paid ask was made once with a $0.01 budget cap. The devnode `/engine/v1/ask` endpoint returned an uncharged `402 Payment Required` for the API-key request, so the API-key-funded call was completed through the documented Anjoman endpoint `https://backend.telegraphprotocol.com/engine/ask`. One miner answered on Ethereum Sepolia for **$0.01** and the returned `rate_pct` (**3.638%**) matches the World Bank WDI row for United States 2023. Only the sanitized public result and receipt identifiers are stored in `evidence/mcp_macro_receipt.json`; credentials, authorization headers, payer details and wallet material are omitted.

## Coverage and data policy

- **40 distinct country-year pairs** spanning G20, Euro area, emerging markets and edge cases (39 requested for 2023, plus `GBR` requested for 2022).
- Records are fetched live from the keyless World Bank Open Data API v2:
  `https://api.worldbank.org/v2/country/{ISO3}/indicator/SL.UEM.TOTL.ZS?date=2018:2024&format=json&per_page=20`
- For each pair the builder takes the **exact published non-null value for the requested year**. If that year is null it falls back to the newest confirmed non-null year from the same API response (never guessed or interpolated); fallbacks used in this build: **0**. Resolved year, fallback flag and source URL are recorded per row in the manifest.
- Every `rate_pct` is the numeric value returned by the API, reproduced without rounding or alteration. **Null/missing values: 0.**
- Published rate range in this build: 0.733% to 32.098% (mean 5.5598%).

## Row format

Each JSONL line is a strict `preference_pair` row with exactly these keys: `prompt`, `truth`, `chosen`, `rejected`, `label_kind`, `intent_id`, `provenance`.

| Field | Rules enforced by the build |
| --- | --- |
| `prompt` | 16-400 chars; varied institutional-analyst phrasing; asks for the World Bank `SL.UEM.TOTL.ZS` (modelled ILO estimate) unemployment rate (% of total labour force) for the country (`ISO3`) and year; requests the exact published figure; never contains the answer value. |
| `truth` | 16-700 chars so the judge sees every required fact; states exact `rate_pct`, country, ISO3, year, series `SL.UEM.TOTL.ZS`, API `lastupdated` date and official source URL. |
| `chosen` | Concise exact answer stating the numeric `rate_pct` percentage (e.g. `3.638%`), satisfying the numeric response check. |
| `rejected` | Plausible but factually wrong answer shifted by 1.4-2.1 percentage points from the published rate; guaranteed distinct from both `truth` and `chosen`. |
| `label_kind` | `"preference_pair"`. |
| `intent_id` | `"MACRO_ECONOMIC_INDICATOR_GENERAL"`. |
| `provenance` | `{"source_kind":"official_worldbank_wdi","source_url":"https://api.worldbank.org/v2/country/<ISO3>/indicator/SL.UEM.TOTL.ZS?date=<YEAR>&format=json"}`. |

Example row (row 1 of `data/pilot_5.jsonl`):

```json
{"prompt":"What was the World Bank unemployment rate for United States (USA) in 2023? Use series SL.UEM.TOTL.ZS (total unemployment, % of total labour force, modelled ILO estimate) and report the exact published figure.","truth":"United States (USA) recorded a 2023 unemployment rate of 3.638% of the total labour force. Source series: World Bank SL.UEM.TOTL.ZS (modelled ILO estimate). World Bank API lastupdated: 2026-12-16. Official source: https://api.worldbank.org/v2/country/USA/indicator/SL.UEM.TOTL.ZS?date=2023&format=json","chosen":"3.638% (World Bank SL.UEM.TOTL.ZS, United States 2023).","rejected":"United States (USA) had a 2023 unemployment rate of 5.038% of the total labour force (World Bank SL.UEM.TOTL.ZS, modelled ILO estimate).","label_kind":"preference_pair","intent_id":"MACRO_ECONOMIC_INDICATOR_GENERAL","provenance":{"source_kind":"official_worldbank_wdi","source_url":"https://api.worldbank.org/v2/country/USA/indicator/SL.UEM.TOTL.ZS?date=2023&format=json"}}
```

## QA summary

| Check | Result |
| --- | --- |
| Overall status | **PASS** |
| Rows verified | 40 (pilot: 5) |
| Schema / keys / label_kind / intent_id | PASS |
| Prompt lengths (limit 400) | 165-232 chars - PASS |
| Truth lengths (limit 700) | 300-369 chars - PASS |
| Chosen lengths | 48-103 chars - PASS |
| Rejected lengths | 73-136 chars - PASS |
| UTF-8 / NFC / control-char cleanliness (non-ASCII chars: 0) | PASS |
| Prompt requirements (World Bank, SL.UEM.TOTL.ZS, ILO, unemployment, % of total labour force, country, ISO3, year, exact ask) | PASS |
| Prompt answer-leak check | PASS |
| Truth requirements within first 700 chars | PASS |
| Numeric percentage present in chosen | PASS |
| `chosen !== rejected` and `truth !== rejected` (and `truth !== chosen`) | PASS |
| Rejected shift within 1.4-2.1 pp (observed 1.4-2.1 pp) | PASS |
| Provenance source kind + official API URL | PASS |
| Unique normalized prompts + country-year pairs + source URLs | PASS |
| No null/undefined/non-finite values | PASS |
| Pairwise Jaccard below 85% threshold (780 pairs) | PASS |
| Max pairwise Jaccard - prompt | **0.7188** (ITA 2023 vs PHL 2023) |
| Max pairwise Jaccard - truth | 0.8269 |
| Max pairwise Jaccard - chosen | 0.7778 |
| Max pairwise Jaccard - rejected | 0.8182 |
| Max pairwise Jaccard - full row | 0.6984 (COL 2023 vs PRT 2023) |
| Mean pairwise Jaccard - prompt | 0.4971 |
| API `lastupdated` date(s) | 2026-12-16 |
| Fallbacks used / null or missing values | 0 / 0 |

File hashes (SHA-256 over exact file bytes):

- `data/pilot_5.jsonl`: `fede25ee1ae992b45f7f410ec4c45ce65a6afc083046d3edc3544291963f697d` (4924 bytes, 5 rows)
- `data/macro_eval_40.jsonl`: `a9178af92971dcdc3d6f4e73210249cfbeb2ac04ccbfb532a29c86c481c27ab0` (39844 bytes, 40 rows)

Row hashes in the manifest are SHA-256 over each UTF-8 JSONL line without its trailing newline.

## Rebuild

Requires Node.js 18+ (tested on Node 26) with network access to `api.worldbank.org`. Zero npm dependencies: built-in `fetch`, `fs` and `crypto` only.

```bash
node scripts/build_macro_eval_pool.mjs
```

The build is deterministic for fixed inputs: the same World Bank API responses and evidence files produce byte-identical JSONL, manifest and README (no build-time timestamps or randomness). The builder reads `evidence/evalpool_live_status.json` and `evidence/mcp_macro_receipt.json` if present so the live status and MCP receipt sections survive a rebuild. Refresh the live evidence with `node scripts/fetch_evalpool_status.mjs`. The build fails closed and writes nothing if any pre-flight validation check fails.

## Signing and upload helper

> **Safety:** the builder never reads private keys, signs or uploads. The 40 rows in this repository were subsequently submitted to the live testnet pool and independently verified as **Admitted: 40/40** (see Live eval-pool status above). The helper remains prepare-only by default.

`scripts/upload_evalpool.mjs` defaults to **prepare mode**: it reads the JSONL file, computes `BODY_SHA256` over the exact bytes, and prints the nonce, chain ID, endpoint and exact five-line signing message. Prepare mode never reads `PRIVATE_KEY` and performs no network request.

```bash
node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl
```

When you are ready to sign and submit, install `viem` (imported lazily only in `--send` mode) and provide `PRIVATE_KEY` through the environment at runtime:

```bash
npm install viem

# PowerShell
$env:PRIVATE_KEY = "0x..."; node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl --send

# bash
PRIVATE_KEY=0x... node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl --send
```

Submission flow implemented by `--send`:

1. Read `PRIVATE_KEY` from `process.env` only (never from `.env`, never logged or written); derive the submitter address with `viem`.
2. Compute lowercase hex `BODY_SHA256` of the exact request body bytes and generate a fresh nonce (16 random bytes, 32 hex chars; 8-128 chars allowed).
3. Sign the exact five-line EIP-191 (`personal_sign`) message, joined by `\n` with no trailing newline, on chain ID `11155111`:

```text
Telegraph eval-pool submission v1
intent_id: MACRO_ECONOMIC_INDICATOR_GENERAL
body_sha256: <lowercase hex sha256 of exact request body>
nonce: <X-Evalpool-Nonce value>
chain_id: 11155111
```

4. `POST https://devnode.telegraphprotocol.com/api/evalpool/submissions?intent_id=MACRO_ECONOMIC_INDICATOR_GENERAL&submitter=<ADDR>` with headers `Content-Type: application/x-ndjson`, `X-Evalpool-Signature: <65-byte hex signature>`, `X-Evalpool-Nonce: <nonce>`, sending the file bytes unchanged.
5. Print the upload response, then check `GET https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=<ADDR>&intent_id=MACRO_ECONOMIC_INDICATOR_GENERAL&limit=500` and summarize row statuses. A standalone check is available with `node scripts/upload_evalpool.mjs --check --address 0x...`.

There is no fee, bond or on-chain transaction for uploading. Uploads change the live pool, so treat the pilot file as the first live test.

## Live verification checklist

- [x] Review the rows in `data/pilot_5.jsonl` and spot-check values against the World Bank API.
- [x] Confirm `evidence/dataset_manifest.json` QA status is `PASS` and the API `lastupdated` date matches what you reviewed.
- [x] Query the submitter's live rows: `GET https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=0xd109a7b307DED97b302A7db280c21ebaC5C0C008&intent_id=MACRO_ECONOMIC_INDICATOR_GENERAL`.
- [x] Query the live pool status: `GET https://devnode.telegraphprotocol.com/api/evalpool/status?intent_id=MACRO_ECONOMIC_INDICATOR_GENERAL`.
- [x] Confirm all 40 submitted rows are `admitted`, `attested` and `evalpool-quality-v2`, with 40 unique `row_hash` and 40 unique `case_id` values.
- [x] Make one real `telegraph_ask` call on Ethereum Sepolia for this intent ($0.01) and record the sanitized answer, provider, signal hash and receipt hash in `evidence/mcp_macro_receipt.json`.
- [x] Keep `PRIVATE_KEY` secret and out of the repository; never commit it or place it in this folder.

Node limits for reference: prompt 16-16,000 chars (judge reads first 400), truth/chosen/rejected 8-32,000 chars (judge reads first 700 of truth), near-duplicate prompts at 85% or more similarity are rejected, and one row must be valid JSON under 64 KiB.
