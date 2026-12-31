#!/usr/bin/env node
/**
 * Fetch the live eval-pool status for MACRO_ECONOMIC_INDICATOR_GENERAL and
 * write evidence/evalpool_live_status.json. Read-only; uses Node built-ins only.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const INTENT_ID = 'MACRO_ECONOMIC_INDICATOR_GENERAL';
const SUBMITTER = '0xd109a7b307DED97b302A7db280c21ebaC5C0C008';
const NODE = 'https://devnode.telegraphprotocol.com';
const EXPECTED_ROWS = 40;

const mineUrl = `${NODE}/api/evalpool/submissions/mine?submitter=${SUBMITTER}&intent_id=${INTENT_ID}`;
const statusUrl = `${NODE}/api/evalpool/status?intent_id=${INTENT_ID}`;

const countBy = (rows, key) =>
  rows.reduce((acc, row) => {
    const value = row[key] ?? 'unknown';
    acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});

async function getJson(url, label) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${label} HTTP ${response.status}: ${text.slice(0, 500)}`);
  }
  return { response, json: JSON.parse(text) };
}

const fetchedAt = new Date().toISOString();
const mineResult = await getJson(mineUrl, 'submissions/mine');
const statusResult = await getJson(statusUrl, 'status');
const mine = mineResult.json;
const status = statusResult.json;
const rows = mine.rows ?? [];
const admittedRows = rows.filter((row) => row.status === 'admitted');

if (mine.count !== EXPECTED_ROWS || rows.length !== EXPECTED_ROWS) {
  throw new Error(`Expected ${EXPECTED_ROWS} rows, got count=${mine.count} rows=${rows.length}`);
}
if (admittedRows.length !== EXPECTED_ROWS) {
  throw new Error(`Expected ${EXPECTED_ROWS} admitted rows, got ${admittedRows.length}`);
}
if (new Set(rows.map((row) => row.row_hash)).size !== EXPECTED_ROWS) {
  throw new Error('Duplicate row_hash values returned by node');
}
if (new Set(rows.map((row) => row.case_id)).size !== EXPECTED_ROWS) {
  throw new Error('Duplicate case_id values returned by node');
}

const evidence = {
  schema_version: 'macro-evalpool-live-status-v1',
  fetched_at: fetchedAt,
  intent_id: INTENT_ID,
  submitter: SUBMITTER,
  node: NODE,
  endpoints: {
    mine: mineUrl,
    status: statusUrl,
  },
  summary: {
    mine_http_status: mineResult.response.status,
    status_http_status: statusResult.response.status,
    mine_count: mine.count,
    rows_returned: rows.length,
    admitted_count: admittedRows.length,
    all_rows_admitted: rows.length === EXPECTED_ROWS && admittedRows.length === EXPECTED_ROWS,
    mine_statuses: countBy(rows, 'status'),
    provenance_classes: countBy(rows, 'provenance_class'),
    quality_rules_versions: countBy(rows, 'quality_rules_version'),
    unique_row_hashes: new Set(rows.map((row) => row.row_hash)).size,
    unique_case_ids: new Set(rows.map((row) => row.case_id)).size,
    current_epoch: status.current_epoch,
    snapshot_activation_epoch: status.snapshot?.activation_epoch ?? null,
    active_snapshot_activation_epoch: status.active_snapshot?.activation_epoch ?? null,
    snapshot_corpus_version: status.snapshot?.corpus_version ?? null,
    active_snapshot_corpus_version: status.active_snapshot?.corpus_version ?? null,
    snapshot_rows: status.snapshot?.rows ?? null,
    snapshot_submitters: status.snapshot?.submitters ?? null,
    snapshot_published_at: status.snapshot?.published_at ?? null,
    pool_by_state: status.by_state,
    pool_counts: status.counts,
    pool_submitters: status.submitters,
    pool_eligible_submitters: status.eligible_submitters,
    min_submitters: status.min_submitters,
    truth_sources: status.truth_sources,
    note:
      `Rows are admitted (${Object.keys(countBy(rows, 'provenance_class')).join(', ')}; ` +
      `${Object.keys(countBy(rows, 'quality_rules_version')).join(', ')}). ` +
      `The active snapshot is from activation_epoch ${status.active_snapshot?.activation_epoch ?? 'n/a'}; ` +
      'rows admitted today become eligible at the next epoch freeze.',
  },
  admitted_rows: admittedRows.map((row, index) => ({
    index: index + 1,
    row_hash: row.row_hash,
    case_id: row.case_id,
    status: row.status,
    provenance_class: row.provenance_class,
    quality_rules_version: row.quality_rules_version,
    created_at: row.created_at,
    updated_at: row.updated_at,
  })),
  mine_response: mine,
  status_response: status,
};

const outputPath = resolve(ROOT, 'evidence', 'evalpool_live_status.json');
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');

console.log(`Wrote evidence/evalpool_live_status.json at ${fetchedAt}`);
console.log(`Admitted: ${admittedRows.length}/${rows.length}; unique row hashes: ${evidence.summary.unique_row_hashes}; unique case IDs: ${evidence.summary.unique_case_ids}`);
console.log(`Current epoch: ${evidence.summary.current_epoch}; active snapshot epoch: ${evidence.summary.active_snapshot_activation_epoch}`);
