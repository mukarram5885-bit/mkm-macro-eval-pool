#!/usr/bin/env node
/**
 * Telegraph Evaluation Pool upload helper for Mission 03 - Institutional Markets.
 * Intent: MACRO_ECONOMIC_INDICATOR_GENERAL (chain ID 11155111, Ethereum Sepolia devnode).
 *
 * SAFETY:
 *   - Default mode is PREPARE ONLY: reads the JSONL file, computes BODY_SHA256 and
 *     prints the exact five-line message to sign. It never reads PRIVATE_KEY and
 *     performs no network request.
 *   - Signing and uploading happen ONLY with --send. PRIVATE_KEY is read from
 *     process.env at runtime (never from .env, never logged, never written).
 *   - viem is imported lazily only for --send: run `npm install viem` first.
 *
 * Usage:
 *   node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl
 *   node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl --send
 *   node scripts/upload_evalpool.mjs --check --address 0xYourAddress
 *   node scripts/upload_evalpool.mjs --file data/macro_eval_40.jsonl --send --no-check
 */

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const INTENT_ID = 'MACRO_ECONOMIC_INDICATOR_GENERAL';
export const DEFAULT_NODE_URL = 'https://devnode.telegraphprotocol.com';
export const CHAIN_ID = 11155111;

const ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/;
const PRIVATE_KEY_REGEX = /^0x[0-9a-fA-F]{64}$/;
const NONCE_REGEX = /^[A-Za-z0-9._~-]{8,128}$/;

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function validateNonce(nonce) {
  if (typeof nonce !== 'string' || !NONCE_REGEX.test(nonce)) {
    throw new Error('Nonce must be 8-128 characters using only letters, digits, ".", "_", "~" or "-".');
  }
  return nonce;
}

export function buildSigningMessage({ intentId = INTENT_ID, bodySha256, nonce, chainId = CHAIN_ID }) {
  const message = [
    'Telegraph eval-pool submission v1',
    `intent_id: ${intentId}`,
    `body_sha256: ${bodySha256}`,
    `nonce: ${nonce}`,
    `chain_id: ${chainId}`,
  ].join('\n');
  if (message.split('\n').length !== 5) throw new Error('Internal error: signing message must have exactly 5 lines');
  return message;
}

function printUsage() {
  console.log(`Telegraph eval-pool upload helper (${INTENT_ID})

Usage:
  node scripts/upload_evalpool.mjs --file <file.jsonl> [options]

Modes:
  (default)             Prepare only: validate file, print BODY_SHA256, nonce, endpoint and
                        the exact 5-line message. Does NOT read PRIVATE_KEY or use the network.
  --send                Sign the message with PRIVATE_KEY (env var) and POST the file bytes.
                        Requires \`npm install viem\` in this folder. Checks /submissions/mine afterwards.
  --check               Only query GET /api/evalpool/submissions/mine (needs --address).

Options:
  --file <path>         JSONL file to upload. Default: data/pilot_5.jsonl
  --intent <id>         Intent ID. Default: ${INTENT_ID}
  --node <url>          Node base URL. Default: ${DEFAULT_NODE_URL}
  --chain-id <id>       Chain ID for the signing message. Default: ${CHAIN_ID}
  --address <0x...>     Submitter address (required for standalone --check; must match key for --send)
  --nonce <value>       Optional explicit nonce (8-128 chars). Default: 16 random bytes as 32 hex chars
  --no-check            With --send: skip the GET /submissions/mine call after upload
  --help                Show this help

Environment:
  PRIVATE_KEY           Only read in --send mode. 0x-prefixed 32-byte hex private key.

Signing message (exactly 5 lines, joined by \\n, no trailing newline):
  Telegraph eval-pool submission v1
  intent_id: <INTENT>
  body_sha256: <lowercase hex sha256 of the exact request body>
  nonce: <X-Evalpool-Nonce value>
  chain_id: ${CHAIN_ID}`);
}

function parseArgs(argv) {
  const args = {
    file: 'data/pilot_5.jsonl',
    intent: INTENT_ID,
    node: DEFAULT_NODE_URL,
    chainId: CHAIN_ID,
    send: false,
    check: false,
    noCheck: false,
    address: null,
    nonce: null,
    help: false,
  };
  const needValue = (flag, i) => {
    if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--file') { args.file = needValue(arg, i); i += 1; }
    else if (arg === '--intent') { args.intent = needValue(arg, i); i += 1; }
    else if (arg === '--node') { args.node = needValue(arg, i); i += 1; }
    else if (arg === '--chain-id') { args.chainId = Number(needValue(arg, i)); i += 1; }
    else if (arg === '--address') { args.address = needValue(arg, i); i += 1; }
    else if (arg === '--nonce') { args.nonce = needValue(arg, i); i += 1; }
    else if (arg === '--send') args.send = true;
    else if (arg === '--check') args.check = true;
    else if (arg === '--no-check') args.noCheck = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${arg}. Use --help for usage.`);
  }
  if (!Number.isInteger(args.chainId) || args.chainId <= 0) throw new Error('--chain-id must be a positive integer');
  args.node = args.node.replace(/\/+$/, '');
  if (args.address !== null && !ADDRESS_REGEX.test(args.address)) {
    throw new Error('--address must be a 0x-prefixed 20-byte hex address');
  }
  return args;
}

/** Read the file as exact bytes and validate the JSONL rows locally (no network, no keys). */
function loadAndCheckFile(filePath, intentId) {
  const absolute = resolve(process.cwd(), filePath);
  if (!existsSync(absolute)) throw new Error(`File not found: ${absolute}`);
  const bytes = readFileSync(absolute); // exact bytes that will be hashed and POSTed
  if (bytes.length === 0) throw new Error(`File is empty: ${absolute}`);
  if (bytes.length > 32 * 1024 * 1024) throw new Error('File is larger than the 32 MB request body limit');

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('File is not valid UTF-8');
  }
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) throw new Error('File contains no JSONL rows');

  const errors = [];
  const rows = [];
  lines.forEach((line, index) => {
    const where = `line ${index + 1}`;
    if (Buffer.byteLength(line, 'utf8') > 64 * 1024) errors.push(`${where}: row exceeds 64 KiB`);
    let row;
    try {
      row = JSON.parse(line);
    } catch (error) {
      errors.push(`${where}: invalid JSON: ${error.message}`);
      return;
    }
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      errors.push(`${where}: row must be a JSON object`);
      return;
    }
    for (const field of ['prompt', 'truth', 'chosen', 'rejected']) {
      if (typeof row[field] !== 'string' || row[field].trim().length === 0) {
        errors.push(`${where}: missing/empty ${field}`);
      } else if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(row[field])) {
        errors.push(`${where}: control character in ${field}`);
      }
    }
    if (row.label_kind !== 'preference_pair') errors.push(`${where}: label_kind must be "preference_pair"`);
    if (row.intent_id !== undefined && row.intent_id !== intentId) {
      errors.push(`${where}: intent_id "${row.intent_id}" does not match "${intentId}"`);
    }
    if (row.chosen && row.rejected && row.chosen === row.rejected) errors.push(`${where}: chosen equals rejected`);
    if (row.truth && row.rejected && row.truth === row.rejected) errors.push(`${where}: truth equals rejected`);
    rows.push(row);
  });
  if (errors.length > 0) {
    throw new Error(`Local file check failed (${errors.length} issue(s)):\n  - ${errors.slice(0, 30).join('\n  - ')}`);
  }
  return { absolute, bytes, rowCount: rows.length, bodySha256: sha256Hex(bytes) };
}

function endpointFor(node, intentId, address) {
  const base = `${node}/api/evalpool/submissions?intent_id=${encodeURIComponent(intentId)}`;
  return address ? `${base}&submitter=${address}` : `${base}&submitter=<ADDR>`;
}

async function checkMine({ node, intentId, address, limit = 500 }) {
  if (!ADDRESS_REGEX.test(address)) throw new Error('A valid 0x-prefixed submitter address is required to check /submissions/mine');
  const url = `${node}/api/evalpool/submissions/mine?submitter=${address}&intent_id=${encodeURIComponent(intentId)}&limit=${limit}`;
  console.log(`\nGET ${url}`);
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  const raw = await response.text();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new Error(`GET /submissions/mine returned HTTP ${response.status} with non-JSON body: ${raw.slice(0, 300)}`);
  }
  if (!response.ok) {
    throw new Error(`GET /submissions/mine failed with HTTP ${response.status}: ${JSON.stringify(body)}`);
  }
  const byStatus = {};
  const byReason = {};
  for (const row of body.rows ?? []) {
    const status = row.status ?? 'unknown';
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    if (row.reason_code) {
      const key = `${status}:${row.reason_code}`;
      byReason[key] = (byReason[key] ?? 0) + 1;
    }
  }
  console.log(JSON.stringify({
    submitter: body.submitter,
    count: body.count,
    by_status: byStatus,
    by_reason: byReason,
    rows: (body.rows ?? []).slice(0, 10).map((r) => ({
      row_hash: r.row_hash,
      status: r.status,
      reason_code: r.reason_code ?? null,
      provenance_class: r.provenance_class ?? null,
      updated_at: r.updated_at ?? null,
    })),
  }, null, 2));
  return body;
}

function printPrepared({ args, info, nonce }) {
  const message = buildSigningMessage({
    intentId: args.intent,
    bodySha256: info.bodySha256,
    nonce,
    chainId: args.chainId,
  });
  console.log('PREPARE MODE ONLY - PRIVATE_KEY was not read, nothing was signed, nothing was uploaded.\n');
  console.log(`File:         ${info.absolute}`);
  console.log(`Bytes:        ${info.bytes.length}`);
  console.log(`Rows:         ${info.rowCount}`);
  console.log(`Intent:       ${args.intent}`);
  console.log(`Chain ID:     ${args.chainId}`);
  console.log(`BODY_SHA256:  ${info.bodySha256}`);
  console.log(`Nonce:        ${nonce}`);
  console.log(`Endpoint:     POST ${endpointFor(args.node, args.intent, args.address)}`);
  console.log('Headers:      Content-Type: application/x-ndjson');
  console.log(`              X-Evalpool-Nonce: ${nonce}`);
  console.log('              X-Evalpool-Signature: <65-byte hex EIP-191 signature; created only in --send mode>');
  console.log('\nExact 5-line message to sign (joined by \\n, no trailing newline):');
  console.log('----- BEGIN MESSAGE -----');
  console.log(message);
  console.log('----- END MESSAGE -----');
  console.log('\nReview the file first. To sign and upload: npm install viem, set PRIVATE_KEY in the environment, then rerun with --send.');
}

async function sendSubmission({ args, info }) {
  // 1. Read the private key ONLY here, from the environment at runtime.
  const privateKey = process.env.PRIVATE_KEY;
  if (!privateKey) {
    throw new Error('PRIVATE_KEY environment variable is not set. Set it at runtime for --send (never commit it or put it in .env).');
  }
  if (!PRIVATE_KEY_REGEX.test(privateKey)) {
    throw new Error('PRIVATE_KEY must be a 0x-prefixed 32-byte hex string.');
  }

  // 2. Lazy-load viem only when actually signing (keeps prepare/check dependency-free).
  let privateKeyToAccount;
  try {
    ({ privateKeyToAccount } = await import('viem/accounts'));
  } catch {
    throw new Error('viem is required for --send. Install it first in this folder: npm install viem');
  }
  const account = privateKeyToAccount(privateKey);
  const address = account.address;
  if (args.address && args.address.toLowerCase() !== address.toLowerCase()) {
    throw new Error(`--address ${args.address} does not match the address derived from PRIVATE_KEY (${address}).`);
  }

  // 3. Build the exact 5-line message on the configured chain ID and sign with EIP-191 personal_sign.
  const nonce = validateNonce(args.nonce ?? randomBytes(16).toString('hex'));
  const message = buildSigningMessage({
    intentId: args.intent,
    bodySha256: info.bodySha256,
    nonce,
    chainId: args.chainId,
  });
  const signature = await account.signMessage({ message });
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new Error('Signing failed: signature is not a 65-byte hex string.');
  }

  const url = endpointFor(args.node, args.intent, address);
  console.log(`Signer:       ${address}`);
  console.log(`BODY_SHA256:  ${info.bodySha256}`);
  console.log(`Nonce:        ${nonce}`);
  console.log(`Chain ID:     ${args.chainId}`);
  console.log(`POST ${url}`);
  console.log(`Sending ${info.bytes.length} bytes (${info.rowCount} rows) exactly as read from disk...`);

  // 4. POST the exact bytes with the signed headers (no re-serialization).
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-ndjson',
      Accept: 'application/json',
      'X-Evalpool-Signature': signature,
      'X-Evalpool-Nonce': nonce,
    },
    body: info.bytes,
    signal: AbortSignal.timeout(120000),
  });
  const raw = await response.text();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    console.log(`HTTP ${response.status} (non-JSON response): ${raw.slice(0, 1000)}`);
    if (!response.ok) throw new Error(`Upload failed with HTTP ${response.status}`);
    return;
  }
  console.log(`HTTP ${response.status}`);
  console.log(JSON.stringify(body, null, 2));
  if (!response.ok) {
    throw new Error(`Upload failed with HTTP ${response.status}: ${body.error ?? raw.slice(0, 300)}`);
  }

  // 5. Check my submissions on the node.
  if (!args.noCheck) {
    await checkMine({ node: args.node, intentId: args.intent, address });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  if (args.check && !args.send) {
    if (!args.address) {
      throw new Error('--check requires --address 0x... (the helper does not read PRIVATE_KEY in check mode).');
    }
    await checkMine({ node: args.node, intentId: args.intent, address: args.address });
    return;
  }
  if (!args.send) {
    // Prepare mode: never touches process.env.PRIVATE_KEY and never uses the network.
    const info = loadAndCheckFile(args.file, args.intent);
    const nonce = validateNonce(args.nonce ?? randomBytes(16).toString('hex'));
    printPrepared({ args, info, nonce });
    return;
  }
  const info = loadAndCheckFile(args.file, args.intent);
  await sendSubmission({ args, info });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  main().catch((error) => {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  });
}
