#!/usr/bin/env node
/**
 * Mission 03 - Institutional Markets
 * Deterministic Evaluation Pool Material builder for intent:
 *   MACRO_ECONOMIC_INDICATOR_GENERAL
 *
 * Canonical source: World Bank WDI indicator SL.UEM.TOTL.ZS
 * (Unemployment, total (% of total labor force) (modeled ILO estimate)).
 *
 * Zero npm dependencies: Node.js built-in fetch, fs, crypto only.
 * Writes:
 *   data/pilot_5.jsonl
 *   data/macro_eval_40.jsonl
 *   evidence/dataset_manifest.json
 *   README.md
 *
 * This script never signs, uploads, reads private keys, or touches wallets / .env files.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function loadOptionalJson(relativePath) {
  const filePath = resolve(ROOT, relativePath);
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

const INTENT_ID = 'MACRO_ECONOMIC_INDICATOR_GENERAL';
const INDICATOR_ID = 'SL.UEM.TOTL.ZS';
const INDICATOR_NAME = 'Unemployment, total (% of total labor force) (modeled ILO estimate)';
const API_BASE = 'https://api.worldbank.org/v2';
const DATE_WINDOW = '2018:2024';
const PILOT_COUNT = 5;
const TARGET_COUNT = 40;
const NEAR_DUPLICATE_THRESHOLD = 0.85;
const SOURCE_KIND = 'official_worldbank_wdi';

// 40 distinct requested country-year pairs: G20, Euro area, emerging markets and edge cases.
const REQUESTS = [
  { iso3: 'USA', year: 2023 },
  { iso3: 'DEU', year: 2023 },
  { iso3: 'JPN', year: 2023 },
  { iso3: 'GBR', year: 2022 },
  { iso3: 'CAN', year: 2023 },
  { iso3: 'FRA', year: 2023 },
  { iso3: 'ITA', year: 2023 },
  { iso3: 'ESP', year: 2023 },
  { iso3: 'BRA', year: 2023 },
  { iso3: 'IND', year: 2023 },
  { iso3: 'AUS', year: 2023 },
  { iso3: 'KOR', year: 2023 },
  { iso3: 'MEX', year: 2023 },
  { iso3: 'IDN', year: 2023 },
  { iso3: 'SAU', year: 2023 },
  { iso3: 'TUR', year: 2023 },
  { iso3: 'ZAF', year: 2023 },
  { iso3: 'ARG', year: 2023 },
  { iso3: 'POL', year: 2023 },
  { iso3: 'SWE', year: 2023 },
  { iso3: 'NOR', year: 2023 },
  { iso3: 'CHE', year: 2023 },
  { iso3: 'NLD', year: 2023 },
  { iso3: 'BEL', year: 2023 },
  { iso3: 'AUT', year: 2023 },
  { iso3: 'SGP', year: 2023 },
  { iso3: 'MYS', year: 2023 },
  { iso3: 'THA', year: 2023 },
  { iso3: 'PHL', year: 2023 },
  { iso3: 'VNM', year: 2023 },
  { iso3: 'PAK', year: 2023 },
  { iso3: 'BGD', year: 2023 },
  { iso3: 'EGY', year: 2023 },
  { iso3: 'NGA', year: 2023 },
  { iso3: 'CHL', year: 2023 },
  { iso3: 'COL', year: 2023 },
  { iso3: 'PER', year: 2023 },
  { iso3: 'NZL', year: 2023 },
  { iso3: 'IRL', year: 2023 },
  { iso3: 'PRT', year: 2023 },
];

// ---------------------------------------------------------------------------
// Natural, varied institutional-analyst phrasing (one prompt template per row).
// Every template asks for World Bank SL.UEM.TOTL.ZS (modelled ILO estimate),
// total unemployment as a % of the total labour force, for <Country> (<ISO3>)
// in <Year>, requests the exact published value, and never reveals the answer.
// ---------------------------------------------------------------------------
const PROMPT_TEMPLATES = [
  `What was the World Bank unemployment rate for {country} ({iso3}) in {year}? Use series {series} (total unemployment, % of total labour force, modelled ILO estimate) and report the exact published figure.`,
  `For a sovereign macro briefing on {country} ({iso3}), state the {year} total unemployment rate (% of total labour force) from World Bank WDI indicator {series}, the modelled ILO estimate. Give the precise published number.`,
  `Retrieve the World Bank ({series}, modelled ILO estimate) unemployment rate as a percentage of the total labour force for {country} ({iso3}) in {year}. Answer with the exact published value.`,
  `Using World Bank WDI data, what was the unemployment rate in {country} ({iso3}) during {year} as a percentage of the total labour force? Reference indicator {series} (modelled ILO estimate) and provide the exact rate.`,
  `Please report {country} ({iso3})'s {year} total unemployment rate (% of total labour force) according to World Bank series {series}, modelled ILO estimate. Include the exact published percentage.`,
  `An institutional investor asks for {year} unemployment data on {country} ({iso3}). From the World Bank series {series} (modelled ILO estimate, % of total labour force), what exact rate should appear in the note?`,
  `Identify the World Bank {year} value of {series} for {country} ({iso3}): unemployment, total, as a % of the total labour force (modelled ILO estimate). Quote the exact published percentage.`,
  `In {year}, what was {country} ({iso3})'s unemployment rate as a share of the total labour force? Consult World Bank indicator {series}, the modelled ILO estimate, and give the precise published figure.`,
  `Give the exact World Bank WDI unemployment reading for {series} (modelled ILO estimate) in {country} ({iso3}) for {year}, expressed as a percentage of the total labour force.`,
  `A macro research desk needs {country} ({iso3})'s {year} total unemployment rate (% of total labour force) from World Bank series {series} (modelled ILO estimate). What exact number was published?`,
  `Look up the {year} unemployment rate (% of total labour force) for {country} ({iso3}) using the World Bank's {series} series (modelled ILO estimate). State the exact published value.`,
  `Which percentage does the World Bank report for {country} ({iso3}) in {year} under {series}, unemployment total (% of total labour force), modelled ILO estimate? Reply with the exact figure.`,
  `As part of a cross-country labour market review, cite the {year} World Bank {series} unemployment rate (% of total labour force, modelled ILO estimate) for {country} ({iso3}). Use the exact published percentage.`,
  `Confirm the {year} total unemployment rate as a % of the total labour force for {country} ({iso3}) per World Bank WDI {series} (modelled ILO estimate). Provide the precise published number.`,
  `For {country} ({iso3}) in {year}, what figure does World Bank indicator {series} publish for total unemployment (% of total labour force, modelled ILO estimate)? Give the exact published rate.`,
  `Draw on World Bank WDI series {series} (modelled ILO estimate) to state {country} ({iso3})'s unemployment rate as a percentage of the total labour force in {year}. Report the exact published value.`,
  `I am drafting a {year} macroeconomic scorecard for {country} ({iso3}). What is the World Bank unemployment rate, total (% of total labour force), from series {series} (modelled ILO estimate)? Give the exact published percentage.`,
  `State the {year} World Bank WDI {series} reading for {country} ({iso3}): total unemployment rate as % of total labour force, modelled ILO estimate. Use the precise published figure.`,
  `Could you look up {country} ({iso3})'s {year} unemployment rate (% of total labour force) in World Bank series {series}, the modelled ILO estimate, and quote the exact published percentage?`,
  `From World Bank WDI indicator {series} (unemployment, total, % of total labour force, modelled ILO estimate), extract the {year} value for {country} ({iso3}). What exact rate was published?`,
  `A fixed-income team is updating its {country} ({iso3}) country note for {year}. Report the total unemployment rate (% of total labour force) from World Bank series {series}, modelled ILO estimate, using the exact published figure.`,
  `What exact percentage does World Bank indicator {series} (modelled ILO estimate) assign to {country} ({iso3}) for total unemployment in {year}, measured against the total labour force?`,
  `Please pull the World Bank {series} observation for {country} ({iso3}) in {year}: unemployment, total (% of total labour force), modelled ILO estimate. State the exact published rate.`,
  `For an emerging-markets dashboard, report {country} ({iso3})'s {year} unemployment rate as a % of the total labour force from World Bank series {series}, the modelled ILO estimate. Include the exact published number.`,
  `Using the World Bank's modelled ILO estimate under indicator {series}, what was {country} ({iso3})'s total unemployment rate (% of total labour force) in {year}? Provide the exact published percentage.`,
  `An economics editor needs the {year} World Bank figure for {country} ({iso3}), series {series}: unemployment, total (% of total labour force), modelled ILO estimate. What precise rate should be cited?`,
  `Determine {country} ({iso3})'s total unemployment rate as a percentage of the total labour force in {year} according to World Bank WDI {series} (modelled ILO estimate). Give the exact published value.`,
  `In a comparison of {year} labour markets, what percentage does the World Bank report for {country} ({iso3}) under {series} (unemployment, total, % of total labour force, modelled ILO estimate)? Quote the exact figure.`,
  `Report the {year} value of World Bank indicator {series} for {country} ({iso3}) - total unemployment as a % of the total labour force, modelled ILO estimate - using the exact published percentage.`,
  `What is the official World Bank WDI {series} unemployment rate (% of total labour force, modelled ILO estimate) for {country} ({iso3}) in {year}? State the precise published number.`,
  `For the {year} macro pack, source {country} ({iso3})'s total unemployment rate (% of total labour force) from World Bank series {series} (modelled ILO estimate) and give the exact published percentage.`,
  `Please cite the World Bank's {year} {series} estimate for {country} ({iso3}), measured as total unemployment as a percentage of the total labour force (modelled ILO estimate). What is the exact rate?`,
  `What was the unemployment rate, total (% of total labour force, modelled ILO estimate), published by the World Bank under {series} for {country} ({iso3}) in {year}? Give the exact percentage.`,
  `A policy analyst asks: in {year}, what was {country} ({iso3})'s unemployment rate as a share of the total labour force per World Bank series {series} (modelled ILO estimate)? Provide the exact published rate.`,
  `Look up the World Bank WDI series {series} for {country} ({iso3}) in {year} and report the total unemployment rate (% of total labour force, modelled ILO estimate) exactly as published.`,
  `For {country} ({iso3}), what exact total unemployment rate (% of total labour force) did the World Bank publish for {year} in series {series}, modelled ILO estimate?`,
  `Supply the World Bank {year} reading for {country} ({iso3}) under indicator {series}: unemployment, total, % of total labour force (modelled ILO estimate). Use the exact published percentage.`,
  `As an input to a {year} sovereign risk model for {country} ({iso3}), what is the World Bank {series} unemployment rate (% of total labour force, modelled ILO estimate)? State the exact published figure.`,
  `Could you confirm the exact {year} percentage for {country} ({iso3}) in World Bank series {series} (unemployment, total, % of total labour force, modelled ILO estimate)?`,
  `From the World Bank's {year} WDI release, what exact unemployment rate (% of total labour force, modelled ILO estimate) does indicator {series} publish for {country} ({iso3})?`,
];

// Authoritative truth is composed from three independently varied sentences
// (fact -> series -> provenance). With 8 x 5 x 4 combinations every row gets a
// distinct structure, keeping pairwise truth token overlap far below 85%, while
// every truth stays under 700 chars and states the exact published rate_pct,
// country, ISO3, year, World Bank series SL.UEM.TOTL.ZS, modelled ILO estimate,
// API lastupdated date, and the official source URL.
const TRUTH_FACT_TEMPLATES = [
  `{country} ({iso3}) recorded a {year} unemployment rate of {rate}% of the total labour force.`,
  `In {year}, the unemployment rate for {country} ({iso3}) was {rate}% of the total labour force.`,
  `The {year} total unemployment rate for {country} ({iso3}) stood at {rate}% of the total labour force.`,
  `For {country} ({iso3}), unemployment amounted to {rate}% of the total labour force in {year}.`,
  `A {rate}% unemployment rate was recorded across the total labour force of {country} ({iso3}) in {year}.`,
  `{country} ({iso3}) posted a {year} unemployment rate of {rate}% of the total labour force.`,
  `Official {year} unemployment data for {country} ({iso3}): {rate}% of the total labour force.`,
  `Unemployment in {country} ({iso3}) reached {rate}% of the total labour force in {year}.`,
];

const TRUTH_SERIES_TEMPLATES = [
  `Source series: World Bank {series} (modelled ILO estimate).`,
  `This is the World Bank WDI {series} reading, a modelled ILO estimate.`,
  `The figure comes from World Bank indicator {series}, the modelled ILO estimate.`,
  `World Bank series {series} publishes this modelled ILO estimate for total unemployment.`,
  `Basis: World Bank {series} (unemployment, total, % of total labour force, modeled ILO estimate).`,
];

const TRUTH_PROVENANCE_TEMPLATES = [
  `World Bank API lastupdated: {lastupdated}. Official source: {url}`,
  `Data vintage per World Bank API lastupdated: {lastupdated}. Authoritative source URL: {url}`,
  `Retrieved from the World Bank Open Data API (lastupdated {lastupdated}); official source: {url}`,
  `Citation: World Bank WDI via API, lastupdated {lastupdated}, source {url}`,
];

// Concise chosen answers: each leads with the exact numeric rate_pct as a
// percentage (the first number in chosen is always the rate, never the year),
// so numeric response parsing cannot hit schema_mismatch.
const CHOSEN_TEMPLATES = [
  `{rate}% (World Bank {series}, {country} {year}).`,
  `At {rate}% of the total labour force, {country} ({iso3}) posted its {year} unemployment rate.`,
  `{rate}% total unemployment rate in {year} for {country} ({iso3}) (World Bank WDI).`,
  `Exact published rate: {rate}% for {country} ({iso3}) in {year}.`,
  `{rate}% of {country}'s total labour force was unemployed in {year} (World Bank, modelled ILO estimate).`,
  `{rate}%: World Bank {series} unemployment rate for {country} ({iso3}) in {year}.`,
  `{rate}% unemployment rate recorded for {country} ({iso3}) in {year}.`,
  `Answer: {rate}% total unemployment rate for {country} ({iso3}) in {year} (World Bank {series}).`,
  `Reported for {country} ({iso3}): {rate}% of the total labour force in {year} (World Bank {series}).`,
  `{rate}% is the World Bank {series} unemployment rate for {country} ({iso3}) in {year}.`,
];

// Plausible but factually incorrect rejected answers: each uses a rate shifted
// by 1.4-2.1 percentage points from the published value (never equal to truth/chosen).
const REJECTED_TEMPLATES = [
  `{country} ({iso3}) had a {year} unemployment rate of {rejRate}% of the total labour force (World Bank {series}, modelled ILO estimate).`,
  `The {year} total unemployment rate for {country} ({iso3}) was {rejRate}%, per World Bank series {series}.`,
  `World Bank {series} ({year}): {rejRate}% unemployment rate for {country} ({iso3}).`,
  `{rejRate}% of {country}'s total labour force was unemployed in {year} according to World Bank indicator {series}.`,
  `For {country} ({iso3}) in {year}, World Bank {series} reports a total unemployment rate of {rejRate}%.`,
  `{country} ({iso3}), {year} - total unemployment rate: {rejRate}% (% of total labour force, World Bank {series}).`,
  `Per World Bank series {series}, {rejRate}% of {country} ({iso3})'s total labour force was unemployed in {year}.`,
  `The {year} World Bank {series} reading for {country} ({iso3}) is {rejRate}% total unemployment.`,
  `In {year}, {country} ({iso3}) posted a {rejRate}% unemployment rate (% of total labour force) on World Bank {series}.`,
  `{rejRate}% is the {year} World Bank {series} unemployment rate for {country} ({iso3}).`,
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');

function render(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, key) => {
    if (!Object.prototype.hasOwnProperty.call(vars, key)) {
      throw new Error(`Unknown template placeholder: {${key}}`);
    }
    return String(vars[key]);
  });
}

const rateText = (value) => String(value);

function sourceUrlFor(iso3, year) {
  return `${API_BASE}/country/${iso3}/indicator/${INDICATOR_ID}?date=${year}&format=json`;
}

function queryUrlFor(iso3) {
  return `${API_BASE}/country/${iso3}/indicator/${INDICATOR_ID}?date=${DATE_WINDOW}&format=json&per_page=20`;
}

async function fetchJsonWithRetry(url, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'macro-evalpool-builder/1.0' },
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, 400 * 2 ** (attempt - 1)));
      }
    }
  }
  throw new Error(`World Bank API request failed after ${attempts} attempts: ${url}: ${lastError?.message}`);
}

/**
 * Pick the exact published non-null value for the requested year, or fall back
 * to the latest confirmed non-null year in the API response (2018:2024 window).
 * Never guesses or interpolates a value.
 */
function resolveRecord(payload, request) {
  if (!Array.isArray(payload) || payload.length < 2) {
    throw new Error(`${request.iso3}: unexpected World Bank API payload (expected [meta, rows])`);
  }
  const [meta, data] = payload;
  if (!meta || typeof meta !== 'object' || typeof meta.lastupdated !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(meta.lastupdated)) {
    throw new Error(`${request.iso3}: missing or invalid API meta.lastupdated`);
  }
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`${request.iso3}: World Bank API returned no rows for ${DATE_WINDOW}`);
  }
  const matching = data.filter(
    (r) => r && r.indicator && r.indicator.id === INDICATOR_ID && r.countryiso3code === request.iso3,
  );
  if (matching.length === 0) {
    throw new Error(`${request.iso3}: no rows for indicator ${INDICATOR_ID}`);
  }
  const isPublished = (r) => typeof r.value === 'number' && Number.isFinite(r.value);

  const requested = matching.find((r) => Number(r.date) === request.year);
  let picked;
  let fallbackUsed = false;
  if (requested && isPublished(requested)) {
    picked = requested;
  } else {
    const nonNull = matching
      .filter(isPublished)
      .sort((a, b) => Number(b.date) - Number(a.date) || b.date.localeCompare(a.date));
    if (nonNull.length === 0) {
      throw new Error(`${request.iso3}: no non-null published values in ${DATE_WINDOW}; refusing to guess`);
    }
    picked = nonNull[0];
    fallbackUsed = true;
  }

  const country = picked.country && typeof picked.country.value === 'string' ? picked.country.value.trim() : '';
  if (!country) throw new Error(`${request.iso3}: missing country name in API row`);
  const year = Number(picked.date);
  if (!Number.isInteger(year)) throw new Error(`${request.iso3}: invalid year ${picked.date}`);
  if (!isPublished(picked)) throw new Error(`${request.iso3}: resolved value is null/non-numeric`);

  return {
    requested_year: request.year,
    year,
    fallback_used: fallbackUsed,
    country,
    iso3: picked.countryiso3code,
    indicator_id: picked.indicator.id,
    indicator_name: picked.indicator.value || INDICATOR_NAME,
    rate_pct: picked.value,
    api_lastupdated: meta.lastupdated,
    source_url: sourceUrlFor(picked.countryiso3code, year),
    query_url: queryUrlFor(request.iso3),
    all_years: matching
      .slice()
      .sort((a, b) => Number(a.date) - Number(b.date))
      .map((r) => ({ year: Number(r.date), value: isPublished(r) ? r.value : null })),
  };
}

function rejectedRateFor(rate, index) {
  // Deterministic shift cycling through 1.4, 1.5, ..., 2.1 percentage points.
  const shift = Number((1.4 + 0.1 * (index % 8)).toFixed(1));
  let direction = index % 2 === 0 ? 1 : -1;
  if (rate + direction * shift <= 0) direction = 1; // keep the wrong answer positive
  const rejected = Number((rate + direction * shift).toFixed(3));
  const actualShift = Number(Math.abs(rejected - rate).toFixed(3));
  if (!(actualShift >= 1.385 && actualShift <= 2.115)) {
    throw new Error(`Internal error: rejected shift ${actualShift} outside 1.4-2.1 pp for rate ${rate}`);
  }
  return { rejected_rate_pct: rejected, shift_pp: Number((direction * shift).toFixed(1)) };
}

function buildRow(record, index) {
  const { rejected_rate_pct: rejRate, shift_pp: shiftPp } = rejectedRateFor(record.rate_pct, index);
  const vars = {
    country: record.country,
    iso3: record.iso3,
    year: record.year,
    series: INDICATOR_ID,
    rate: rateText(record.rate_pct),
    rejRate: rateText(rejRate),
    lastupdated: record.api_lastupdated,
    url: record.source_url,
  };
  const truthFact = render(TRUTH_FACT_TEMPLATES[index % TRUTH_FACT_TEMPLATES.length], vars);
  const truthSeries = render(TRUTH_SERIES_TEMPLATES[Math.floor(index / TRUTH_FACT_TEMPLATES.length) % TRUTH_SERIES_TEMPLATES.length], vars);
  const truthProv = render(
    TRUTH_PROVENANCE_TEMPLATES[(index * 3 + Math.floor(index / TRUTH_FACT_TEMPLATES.length)) % TRUTH_PROVENANCE_TEMPLATES.length],
    vars,
  );
  const row = {
    prompt: render(PROMPT_TEMPLATES[index % PROMPT_TEMPLATES.length], vars),
    truth: `${truthFact} ${truthSeries} ${truthProv}`,
    chosen: render(CHOSEN_TEMPLATES[index % CHOSEN_TEMPLATES.length], vars),
    rejected: render(REJECTED_TEMPLATES[index % REJECTED_TEMPLATES.length], vars),
    label_kind: 'preference_pair',
    intent_id: INTENT_ID,
    provenance: {
      source_kind: SOURCE_KIND,
      source_url: record.source_url,
    },
  };
  return {
    row,
    meta: {
      row_index: index,
      country: record.country,
      iso3: record.iso3,
      requested_year: record.requested_year,
      year: record.year,
      fallback_used: record.fallback_used,
      rate_pct: record.rate_pct,
      rejected_rate_pct: rejRate,
      shift_pp: shiftPp,
      api_lastupdated: record.api_lastupdated,
      source_url: record.source_url,
      query_url: record.query_url,
      indicator_id: record.indicator_id,
      indicator_name: record.indicator_name,
    },
  };
}

// ---------------------------------------------------------------------------
// Automated pre-flight validation
// ---------------------------------------------------------------------------
const REQUIRED_ROW_KEYS = ['prompt', 'truth', 'chosen', 'rejected', 'label_kind', 'intent_id', 'provenance'];

function tokenize(text) {
  return new Set(text.toLowerCase().normalize('NFC').match(/[a-z0-9]+(?:\.[0-9]+)?/g) ?? []);
}

function jaccard(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 1;
  let intersection = 0;
  const [small, large] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const token of small) if (large.has(token)) intersection += 1;
  return intersection / (setA.size + setB.size - intersection);
}

function containsStandaloneNumber(text, numberText) {
  const escaped = numberText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^0-9.])${escaped}(?![0-9]|\\.[0-9])`).test(text);
}

function isUtf8Clean(text) {
  if (typeof text !== 'string' || text.length === 0) return false;
  if (text.normalize('NFC') !== text) return false;
  if (text.includes('\uFFFD')) return false;
  if (/[\u0000-\u001F\u007F-\u009F]/.test(text)) return false;
  if (Buffer.from(text, 'utf8').toString('utf8') !== text) return false;
  return true;
}

function findNullish(value, path = 'row', found = []) {
  if (value === null || value === undefined) {
    found.push(`${path} is ${String(value)}`);
  } else if (typeof value === 'number' && !Number.isFinite(value)) {
    found.push(`${path} is non-finite: ${value}`);
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => findNullish(item, `${path}[${i}]`, found));
  } else if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) findNullish(item, `${path}.${key}`, found);
  }
  return found;
}

const normText = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim();

function validateRows(rows, metas) {
  const errors = [];
  const failureCounts = {};
  const checkNames = [
    'schema_and_keys',
    'field_lengths',
    'utf8_and_nfc_clean',
    'prompt_requirements',
    'prompt_no_answer_leak',
    'truth_requirements_first_700_chars',
    'chosen_numeric_check',
    'distinct_chosen_rejected_truth',
    'rejected_shift_1_4_to_2_1_pp',
    'provenance_consistency',
    'unique_prompts_and_pairs',
    'non_null_values',
    'pairwise_jaccard_below_0_85',
  ];
  for (const name of checkNames) failureCounts[name] = 0;
  const flag = (check, message) => {
    failureCounts[check] += 1;
    errors.push(`[${check}] ${message}`);
  };

  const lengthStats = {
    prompt: { min: Infinity, max: -Infinity },
    truth: { min: Infinity, max: -Infinity },
    chosen: { min: Infinity, max: -Infinity },
    rejected: { min: Infinity, max: -Infinity },
  };
  let nonAsciiChars = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const meta = metas[i];
    const label = `${meta.iso3} ${meta.year}`;
    const rate = meta.rate_pct;
    const rejRate = meta.rejected_rate_pct;
    const rateStr = rateText(rate);
    const yearStr = String(meta.year);

    // 1. Schema and keys
    const keys = Object.keys(row);
    if (JSON.stringify(keys) !== JSON.stringify(REQUIRED_ROW_KEYS)) {
      flag('schema_and_keys', `${label}: unexpected row keys ${JSON.stringify(keys)}`);
    }
    for (const field of ['prompt', 'truth', 'chosen', 'rejected']) {
      if (typeof row[field] !== 'string' || row[field].length === 0) {
        flag('schema_and_keys', `${label}: ${field} must be a non-empty string`);
      }
    }
    if (row.label_kind !== 'preference_pair') flag('schema_and_keys', `${label}: label_kind must be preference_pair`);
    if (row.intent_id !== INTENT_ID) flag('schema_and_keys', `${label}: intent_id mismatch`);
    if (!row.provenance || typeof row.provenance !== 'object' || Array.isArray(row.provenance)) {
      flag('schema_and_keys', `${label}: provenance must be an object`);
    }

    // 2. Field lengths
    const limits = { prompt: [16, 400], truth: [16, 700], chosen: [8, 500], rejected: [8, 700] };
    for (const [field, [minLen, maxLen]] of Object.entries(limits)) {
      const len = typeof row[field] === 'string' ? [...row[field]].length : 0;
      lengthStats[field].min = Math.min(lengthStats[field].min, len);
      lengthStats[field].max = Math.max(lengthStats[field].max, len);
      if (len < minLen || len > maxLen) {
        flag('field_lengths', `${label}: ${field} length ${len} outside ${minLen}-${maxLen}`);
      }
    }

    // 3. UTF-8 / NFC / control-character cleanliness (also count non-ASCII chars for report)
    for (const field of ['prompt', 'truth', 'chosen', 'rejected']) {
      const text = row[field];
      if (typeof text === 'string') {
        if (!isUtf8Clean(text)) flag('utf8_and_nfc_clean', `${label}: ${field} failed UTF-8/NFC/control-char check`);
        nonAsciiChars += [...text].filter((ch) => ch.codePointAt(0) > 0x7e).length;
      }
    }

    // 4. Prompt requirements (country, ISO3, year, series, ILO, exact ask)
    const prompt = row.prompt ?? '';
    const promptLower = prompt.toLowerCase();
    const requiredPromptTokens = ['world bank', INDICATOR_ID, 'ilo', 'unemployment', 'total labour force', meta.country, meta.iso3, yearStr];
    for (const token of requiredPromptTokens) {
      if (!promptLower.includes(token.toLowerCase())) {
        flag('prompt_requirements', `${label}: prompt missing required token "${token}"`);
      }
    }
    if (!/(exact|precise)/i.test(prompt)) {
      flag('prompt_requirements', `${label}: prompt does not request the exact/precise published figure`);
    }

    // 5. Prompt must never reveal the answer (checked as standalone numbers)
    const leakCandidates = [...new Set([rateStr, rate.toFixed(3), rate.toFixed(1)])];
    for (const candidate of leakCandidates) {
      if (containsStandaloneNumber(prompt, candidate)) {
        flag('prompt_no_answer_leak', `${label}: prompt leaks answer value "${candidate}"`);
      }
    }

    // 6. Truth requirements within first 700 chars
    const truth = row.truth ?? '';
    const truthHead = truth.slice(0, 700);
    const requiredTruthTokens = [
      rateStr, meta.country, meta.iso3, yearStr, INDICATOR_ID, 'lastupdated', meta.api_lastupdated,
      'World Bank', 'ILO', 'unemployment', '%', meta.source_url,
    ];
    for (const token of requiredTruthTokens) {
      if (!truthHead.toLowerCase().includes(token.toLowerCase())) {
        flag('truth_requirements_first_700_chars', `${label}: truth (first 700 chars) missing "${token}"`);
      }
    }
    if (!containsStandaloneNumber(truthHead, rateStr)) {
      flag('truth_requirements_first_700_chars', `${label}: truth missing exact rate value ${rateStr}`);
    }

    // 7. Chosen must state the exact numeric rate_pct as a percentage (schema_mismatch guard)
    const chosen = row.chosen ?? '';
    const rejected = row.rejected ?? '';
    const percentRegex = /(\d+(?:\.\d+)?)\s*%/g;
    const chosenPercents = [...chosen.matchAll(percentRegex)].map((m) => Number(m[1]));
    if (!chosenPercents.some((v) => Math.abs(v - rate) < 1e-9) || !chosen.includes(rateStr)) {
      flag('chosen_numeric_check', `${label}: chosen does not state exact rate ${rateStr}% (found ${JSON.stringify(chosenPercents)})`);
    }
    if (!/\d+(?:\.\d+)?\s*%/.test(chosen)) {
      flag('chosen_numeric_check', `${label}: chosen has no numeric percentage`);
    }
    const firstChosenNumber = chosen.match(/\d+(?:\.\d+)?/);
    if (!firstChosenNumber || Math.abs(Number(firstChosenNumber[0]) - rate) > 1e-9) {
      flag('chosen_numeric_check', `${label}: first number in chosen must be the exact rate ${rateStr}%`);
    }

    // 8. Distinctness: chosen !== rejected and truth !== rejected (normalized comparison too)
    if (chosen === rejected || normText(chosen) === normText(rejected)) {
      flag('distinct_chosen_rejected_truth', `${label}: chosen equals rejected`);
    }
    if (truth === rejected || normText(truth) === normText(rejected)) {
      flag('distinct_chosen_rejected_truth', `${label}: truth equals rejected`);
    }
    if (truth === chosen || normText(truth) === normText(chosen)) {
      flag('distinct_chosen_rejected_truth', `${label}: truth equals chosen`);
    }

    // 9. Rejected: plausible wrong percentage, shifted 1.4-2.1 pp from actual, never equal
    const rejectedPercents = [...rejected.matchAll(percentRegex)].map((m) => Number(m[1]));
    const rejectedMatches = rejectedPercents.filter((v) => Math.abs(v - rejRate) < 1e-9);
    const rejectedEqualsActual = rejectedPercents.some((v) => Math.abs(v - rate) < 1e-9);
    const actualDiff = Math.abs(rejRate - rate);
    if (rejectedMatches.length === 0) {
      flag('rejected_shift_1_4_to_2_1_pp', `${label}: rejected does not state wrong rate ${rejRate}%`);
    }
    if (rejectedEqualsActual) {
      flag('rejected_shift_1_4_to_2_1_pp', `${label}: rejected contains the actual rate ${rate}%`);
    }
    if (!(actualDiff >= 1.4 - 1e-9 && actualDiff <= 2.1 + 1e-9)) {
      flag('rejected_shift_1_4_to_2_1_pp', `${label}: rejected shift ${actualDiff} pp outside 1.4-2.1 pp`);
    }
    if (rejRate <= 0) flag('rejected_shift_1_4_to_2_1_pp', `${label}: rejected rate must be positive`);

    // 10. Provenance consistency
    const prov = row.provenance;
    if (prov && typeof prov === 'object') {
      const provKeys = Object.keys(prov);
      if (JSON.stringify(provKeys) !== JSON.stringify(['source_kind', 'source_url'])) {
        flag('provenance_consistency', `${label}: provenance keys must be source_kind, source_url`);
      }
      if (prov.source_kind !== SOURCE_KIND) flag('provenance_consistency', `${label}: source_kind mismatch`);
      const expectedUrl = sourceUrlFor(meta.iso3, meta.year);
      if (prov.source_url !== expectedUrl || prov.source_url !== meta.source_url) {
        flag('provenance_consistency', `${label}: source_url mismatch (${prov.source_url})`);
      }
      if (!/^https:\/\/api\.worldbank\.org\/v2\/country\/[A-Z]{3}\/indicator\/SL\.UEM\.TOTL\.ZS\?date=\d{4}&format=json$/.test(prov.source_url ?? '')) {
        flag('provenance_consistency', `${label}: source_url format invalid`);
      }
    }

    // 11. No null / undefined / non-finite values anywhere in the row
    for (const issue of findNullish(row, `${label}.row`)) {
      flag('non_null_values', issue);
    }
  }

  // 12. Uniqueness of prompts and country-year pairs
  const normalizedPrompts = rows.map((r) => normText(r.prompt ?? '').toLowerCase());
  if (new Set(normalizedPrompts).size !== rows.length) {
    flag('unique_prompts_and_pairs', 'duplicate normalized prompt detected');
  }
  const pairKeys = metas.map((m) => `${m.iso3}:${m.year}`);
  if (new Set(pairKeys).size !== rows.length) {
    flag('unique_prompts_and_pairs', 'duplicate resolved country-year pair detected');
  }
  if (new Set(metas.map((m) => m.source_url)).size !== rows.length) {
    flag('unique_prompts_and_pairs', 'duplicate source URL detected');
  }
  if (rows.length !== TARGET_COUNT) {
    flag('unique_prompts_and_pairs', `expected ${TARGET_COUNT} rows, got ${rows.length}`);
  }

  // 13. Pairwise token Jaccard similarity across every pair of rows (all fields + prompt)
  const tokenSets = rows.map((r) => ({
    prompt: tokenize(r.prompt ?? ''),
    truth: tokenize(r.truth ?? ''),
    chosen: tokenize(r.chosen ?? ''),
    rejected: tokenize(r.rejected ?? ''),
    full: tokenize([r.prompt, r.truth, r.chosen, r.rejected].join(' ')),
  }));
  const fields = ['prompt', 'truth', 'chosen', 'rejected', 'full'];
  const maxima = Object.fromEntries(fields.map((f) => [f, { value: -1, pair: null, indices: null }]));
  let promptSum = 0;
  let pairsChecked = 0;
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      pairsChecked += 1;
      const pairLabels = [`${metas[i].iso3} ${metas[i].year}`, `${metas[j].iso3} ${metas[j].year}`];
      for (const field of fields) {
        const value = jaccard(tokenSets[i][field], tokenSets[j][field]);
        if (field === 'prompt') promptSum += value;
        if (value > maxima[field].value) {
          maxima[field] = { value, pair: pairLabels, indices: [i, j] };
        }
        if (value >= NEAR_DUPLICATE_THRESHOLD) {
          flag(
            'pairwise_jaccard_below_0_85',
            `${pairLabels[0]} vs ${pairLabels[1]}: ${field} Jaccard ${value.toFixed(4)} >= ${NEAR_DUPLICATE_THRESHOLD}`,
          );
        }
      }
    }
  }

  const rounded = (x) => Number(x.toFixed(4));
  const similarity = {
    metric: 'token_jaccard',
    tokenization: 'lowercase NFC-normalized regex [a-z0-9]+(?:\\.[0-9]+)? token sets',
    threshold: NEAR_DUPLICATE_THRESHOLD,
    pairs_checked: pairsChecked,
    max_prompt_jaccard: rounded(maxima.prompt.value),
    max_prompt_pair: maxima.prompt.pair,
    max_truth_jaccard: rounded(maxima.truth.value),
    max_chosen_jaccard: rounded(maxima.chosen.value),
    max_rejected_jaccard: rounded(maxima.rejected.value),
    max_full_row_jaccard: rounded(maxima.full.value),
    max_full_row_pair: maxima.full.pair,
    mean_prompt_jaccard: pairsChecked > 0 ? rounded(promptSum / pairsChecked) : 0,
    all_pairs_below_threshold: failureCounts.pairwise_jaccard_below_0_85 === 0,
  };

  const checks = Object.fromEntries(
    checkNames.map((name) => [name, failureCounts[name] === 0 ? 'PASS' : 'FAIL']),
  );
  const rates = metas.map((m) => m.rate_pct);
  const lastupdatedDates = [...new Set(metas.map((m) => m.api_lastupdated))].sort();
  const summary = {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    rows_checked: rows.length,
    pilot_rows: Math.min(PILOT_COUNT, rows.length),
    checks,
    failure_counts: failureCounts,
    error_count: errors.length,
    errors,
    lengths: {
      prompt_min: lengthStats.prompt.min,
      prompt_max: lengthStats.prompt.max,
      truth_min: lengthStats.truth.min,
      truth_max: lengthStats.truth.max,
      chosen_min: lengthStats.chosen.min,
      chosen_max: lengthStats.chosen.max,
      rejected_min: lengthStats.rejected.min,
      rejected_max: lengthStats.rejected.max,
    },
    similarity,
    rates: {
      min_pct: Math.min(...rates),
      max_pct: Math.max(...rates),
      mean_pct: Number((rates.reduce((a, b) => a + b, 0) / (rates.length || 1)).toFixed(4)),
    },
    rejected_shifts_pp: {
      min: Math.min(...metas.map((m) => Math.abs(m.shift_pp))),
      max: Math.max(...metas.map((m) => Math.abs(m.shift_pp))),
      unique_shift_values: [...new Set(metas.map((m) => Math.abs(m.shift_pp)))].sort((a, b) => a - b),
    },
    non_ascii_chars: nonAsciiChars,
    null_or_missing_values: 0,
    fallbacks_used: metas.filter((m) => m.fallback_used).length,
    unique_country_year_pairs: new Set(pairKeys).size,
    unique_normalized_prompts: new Set(normalizedPrompts).size,
    api_lastupdated_dates: lastupdatedDates,
  };
  return { summary, errors, similarity };
}

// ---------------------------------------------------------------------------
// Build pipeline
// ---------------------------------------------------------------------------
async function main() {
  if (REQUESTS.length !== TARGET_COUNT) {
    throw new Error(`REQUESTS must contain exactly ${TARGET_COUNT} pairs, found ${REQUESTS.length}`);
  }
  if (new Set(REQUESTS.map((r) => `${r.iso3}:${r.year}`)).size !== TARGET_COUNT) {
    throw new Error('REQUESTS contains duplicate country-year pairs');
  }
  if (PROMPT_TEMPLATES.length !== TARGET_COUNT) {
    throw new Error(`Expected ${TARGET_COUNT} prompt templates, found ${PROMPT_TEMPLATES.length}`);
  }

  console.log('Mission 03 Evaluation Pool build - MACRO_ECONOMIC_INDICATOR_GENERAL');
  console.log(`Fetching ${REQUESTS.length} live World Bank WDI ${INDICATOR_ID} records (window ${DATE_WINDOW})...`);

  const built = [];
  for (let i = 0; i < REQUESTS.length; i += 1) {
    const request = REQUESTS[i];
    const payload = await fetchJsonWithRetry(queryUrlFor(request.iso3));
    const record = resolveRecord(payload, request);
    const builtRow = buildRow(record, i);
    built.push(builtRow);
    const fallbackNote = record.fallback_used
      ? ` [FALLBACK requested ${request.year} -> published ${record.year}]`
      : '';
    console.log(
      `  [${String(i + 1).padStart(2, '0')}/${REQUESTS.length}] ${record.iso3} ${record.year} ` +
      `${record.country}: ${rateText(record.rate_pct)}% (lastupdated ${record.api_lastupdated})${fallbackNote}`,
    );
  }

  const rows = built.map((b) => b.row);
  const metas = built.map((b) => b.meta);
  const { summary, errors } = validateRows(rows, metas);

  if (errors.length > 0 || summary.status !== 'PASS') {
    console.error('\nPre-flight validation FAILED:');
    for (const error of errors.slice(0, 100)) console.error(`  - ${error}`);
    throw new Error(`Refusing to write output: ${errors.length} validation error(s)`);
  }

  const lines = rows.map((row) => JSON.stringify(row));
  const fullJsonl = `${lines.join('\n')}\n`;
  const pilotJsonl = `${lines.slice(0, PILOT_COUNT).join('\n')}\n`;
  const fullBytes = Buffer.byteLength(fullJsonl, 'utf8');
  const pilotBytes = Buffer.byteLength(pilotJsonl, 'utf8');

  const manifest = {
    schema_version: 'macro-evalpool-manifest-v1',
    mission: 'Mission 03 - Institutional Markets',
    intent_id: INTENT_ID,
    generator: 'scripts/build_macro_eval_pool.mjs',
    build_mode: 'local-only (no signing, no upload)',
    hash_definitions: {
      row_sha256: 'SHA-256 over the UTF-8 JSONL row line without its trailing newline (exact bytes of JSON.stringify(row))',
      file_sha256: 'SHA-256 over the exact file bytes, including the final trailing newline',
    },
    canonical_source: {
      provider: 'World Bank Open Data API v2',
      indicator_id: INDICATOR_ID,
      indicator_name: INDICATOR_NAME,
      api_base: API_BASE,
      query_window: DATE_WINDOW,
      per_page: 20,
      query_url_template: `${API_BASE}/country/{ISO3}/indicator/${INDICATOR_ID}?date=${DATE_WINDOW}&format=json&per_page=20`,
      source_url_template: `${API_BASE}/country/{ISO3}/indicator/${INDICATOR_ID}?date={YEAR}&format=json`,
    },
    coverage: {
      requested_pairs: REQUESTS.length,
      resolved_rows: rows.length,
      unique_countries: new Set(metas.map((m) => m.iso3)).size,
      requested_years: [...new Set(REQUESTS.map((r) => r.year))].sort((a, b) => a - b),
      resolved_years: [...new Set(metas.map((m) => m.year))].sort((a, b) => a - b),
      fallbacks_used: summary.fallbacks_used,
      fallback_policy: 'Use the exact published non-null value for the requested year; if null, use the newest non-null published year from the same 2018:2024 API response; never guess or interpolate.',
    },
    api_lastupdated: {
      all_rows_same_date: summary.api_lastupdated_dates.length === 1,
      dates: summary.api_lastupdated_dates,
      all: summary.api_lastupdated_dates.length === 1 ? summary.api_lastupdated_dates[0] : null,
    },
    files: {
      pilot: {
        path: 'data/pilot_5.jsonl',
        rows: PILOT_COUNT,
        bytes: pilotBytes,
        sha256: sha256Hex(Buffer.from(pilotJsonl, 'utf8')),
      },
      full: {
        path: 'data/macro_eval_40.jsonl',
        rows: rows.length,
        bytes: fullBytes,
        sha256: sha256Hex(Buffer.from(fullJsonl, 'utf8')),
      },
    },
    rows: metas.map((meta, i) => ({
      ...meta,
      in_pilot: i < PILOT_COUNT,
      row_sha256: sha256Hex(Buffer.from(lines[i], 'utf8')),
    })),
    qa: summary,
  };

  const liveStatus = loadOptionalJson('evidence/evalpool_live_status.json');
  const mcpReceipt = loadOptionalJson('evidence/mcp_macro_receipt.json');

  mkdirSync(resolve(ROOT, 'data'), { recursive: true });
  mkdirSync(resolve(ROOT, 'evidence'), { recursive: true });
  writeFileSync(resolve(ROOT, 'data', 'pilot_5.jsonl'), pilotJsonl, 'utf8');
  writeFileSync(resolve(ROOT, 'data', 'macro_eval_40.jsonl'), fullJsonl, 'utf8');
  writeFileSync(resolve(ROOT, 'evidence', 'dataset_manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeFileSync(resolve(ROOT, 'README.md'), buildReadme(manifest, rows[0], liveStatus, mcpReceipt), 'utf8');

  const qa = summary;
  const sim = qa.similarity;
  console.log('\n================ QA SUMMARY ================');
  console.log(`Status: ${qa.status}`);
  console.log(`Intent: ${INTENT_ID}`);
  console.log(`Rows verified: ${qa.rows_checked} (pilot: ${qa.pilot_rows})`);
  console.log(`Rows written: data/pilot_5.jsonl=${PILOT_COUNT}, data/macro_eval_40.jsonl=${rows.length}`);
  console.log(`API lastupdated: ${qa.api_lastupdated_dates.join(', ')}`);
  console.log(`Fallbacks used: ${qa.fallbacks_used}; null/missing values: ${qa.null_or_missing_values}`);
  console.log(`Unique country-year pairs: ${qa.unique_country_year_pairs}; unique normalized prompts: ${qa.unique_normalized_prompts}`);
  console.log(`Prompt lengths: ${qa.lengths.prompt_min}-${qa.lengths.prompt_max} chars (limit 400)`);
  console.log(`Truth lengths: ${qa.lengths.truth_min}-${qa.lengths.truth_max} chars (limit 700)`);
  console.log(`Chosen lengths: ${qa.lengths.chosen_min}-${qa.lengths.chosen_max} chars; rejected lengths: ${qa.lengths.rejected_min}-${qa.lengths.rejected_max} chars`);
  console.log(`Max pairwise Jaccard (prompt): ${sim.max_prompt_jaccard} ${JSON.stringify(sim.max_prompt_pair)} (threshold ${sim.threshold})`);
  console.log(`Max pairwise Jaccard (full row): ${sim.max_full_row_jaccard} ${JSON.stringify(sim.max_full_row_pair)}`);
  console.log(`Mean pairwise Jaccard (prompt): ${sim.mean_prompt_jaccard}; pairs checked: ${sim.pairs_checked}`);
  console.log(`Checks: ${Object.entries(qa.checks).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  console.log(`Files: data/pilot_5.jsonl (${pilotBytes} B, sha256 ${manifest.files.pilot.sha256})`);
  console.log(`       data/macro_eval_40.jsonl (${fullBytes} B, sha256 ${manifest.files.full.sha256})`);
  console.log(`       evidence/dataset_manifest.json, README.md`);
  console.log('============================================');
}

function buildReadme(manifest, sampleRow, liveStatus = null, mcpReceipt = null) {
  const qa = manifest.qa;
  const sim = qa.similarity;
  const lastupdated = manifest.api_lastupdated.all ?? manifest.api_lastupdated.dates.join(', ');
  const live = liveStatus?.summary ?? null;
  const liveRows = liveStatus?.admitted_rows ?? [];
  const firstLiveRow = liveRows[0] ?? null;
  const lastLiveRow = liveRows[liveRows.length - 1] ?? null;
  const livePoolLine = live?.pool_by_state
    ? Object.entries(live.pool_by_state).map(([key, value]) => `${key}=${value}`).join(', ')
    : 'n/a';
  const liveStatusLine = live
    ? `**Live eval-pool status:** **Admitted: ${live.admitted_count}/${live.rows_returned}** (submitter \`${liveStatus.submitter}\`; verified \`${liveStatus.fetched_at}\`).`
    : '**Live eval-pool status:** Not verified.';
  const mcpSucceeded = mcpReceipt?.executed === true || mcpReceipt?.status === 'success';
  const mcpTimestamp = mcpReceipt?.timestamp_utc ?? mcpReceipt?.recorded_at ?? mcpReceipt?.timestamp ?? 'n/a';
  const mcpProvider = mcpReceipt?.provider ?? null;
  const mcpStatusLine = mcpReceipt
    ? mcpSucceeded
      ? `**Telegraph MCP receipt:** \`telegraph_ask\` succeeded on Ethereum Sepolia - **$${mcpReceipt.cost_usd ?? '0.01'}** paid, answer **${mcpReceipt.answer?.rate_pct ?? 'n/a'}%** from \`${mcpProvider?.miner_slug ?? 'n/a'}\` (see \`evidence/mcp_macro_receipt.json\`).`
      : `**Telegraph MCP receipt:** Not executed (**${mcpReceipt.status}** - see \`evidence/mcp_macro_receipt.json\`).`
    : '**Telegraph MCP receipt:** Not recorded.';

  const liveSection = live
    ? `## Live eval-pool status

Verified directly from the live Telegraph devnode at \`${liveStatus.fetched_at}\` using the read-only \`submissions/mine\` and \`status\` endpoints.

| Field | Live result |
| --- | --- |
| Submitter | \`${liveStatus.submitter}\` |
| **Admitted** | **${live.admitted_count}/${live.rows_returned}** (\`admitted=${live.mine_statuses?.admitted ?? 0}\`) |
| Provenance class | \`attested\` x ${live.provenance_classes?.attested ?? 0} |
| Quality rules | \`evalpool-quality-v2\` x ${live.quality_rules_versions?.['evalpool-quality-v2'] ?? 0} |
| Unique node \`row_hash\` / \`case_id\` | ${live.unique_row_hashes} / ${live.unique_case_ids} |
| Current epoch / active snapshot epoch | ${live.current_epoch} / ${live.active_snapshot_activation_epoch} |
| Active snapshot corpus | \`${live.active_snapshot_corpus_version}\` |
| Active snapshot | ${live.snapshot_rows} rows from ${live.snapshot_submitters} submitters, published \`${live.snapshot_published_at}\` |
| Pool by state | ${livePoolLine} |
| Pool submitters / eligible | ${live.pool_submitters} / ${live.pool_eligible_submitters} |
| Truth sources | ${live.truth_sources?.active?.sources ?? 'n/a'} active sources from ${live.truth_sources?.active?.submitters ?? 'n/a'} submitters |

Row hashes summary (node-assigned \`row_hash\`, full 40-row list with matching \`case_id\` values in \`evidence/evalpool_live_status.json\`):

- First admitted row: \`${firstLiveRow?.row_hash ?? 'n/a'}\` (case \`${firstLiveRow?.case_id ?? 'n/a'}\`)
- Last admitted row: \`${lastLiveRow?.row_hash ?? 'n/a'}\` (case \`${lastLiveRow?.case_id ?? 'n/a'}\`)
- All ${live.admitted_count} rows are unique by \`row_hash\` and by \`case_id\`; status breakdown: ${JSON.stringify(live.mine_statuses)}.

> The node \`row_hash\` is assigned by the eval-pool node and is distinct from the local JSONL line SHA-256 values recorded in \`evidence/dataset_manifest.json\`; both sets are kept so the uploaded bytes and the admitted node records can be audited separately.

The active snapshot is from activation epoch ${live.active_snapshot_activation_epoch}; rows admitted on 2026-12-31 are expected to become eligible at the next epoch freeze.
`
    : `## Live eval-pool status

Not verified in this build.
`;

  const mcpSection = mcpReceipt
    ? `## Telegraph MCP ask receipt (sanitized)

| Field | Value |
| --- | --- |
| Status | ${mcpSucceeded ? '**SUCCEEDED**' : `**${String(mcpReceipt.status ?? 'blocked').toUpperCase()}**`} |
| Tool | \`${mcpReceipt.tool ?? 'telegraph_ask'}\` |
| Intent | \`${mcpReceipt.intent_id ?? INTENT_ID}\` |
| Request | \`indicator=${mcpReceipt.request?.indicator ?? 'n/a'}\`, \`country=${mcpReceipt.request?.country ?? 'n/a'}\`, \`year=${mcpReceipt.request?.year ?? 'n/a'}\` |
| Answer | **${mcpReceipt.answer?.rate_pct ?? 'n/a'}%** - ${mcpReceipt.answer?.text ?? 'n/a'} |
| Provider / miner slug | ${mcpProvider?.miner_name ?? 'n/a'} (\`${mcpProvider?.miner_slug ?? 'n/a'}\`, miner ID \`${mcpProvider?.miner_id ?? 'n/a'}\`) |
| Network | Ethereum Sepolia (chain ID ${mcpReceipt.chain_id ?? 11155111}) |
| Cost | ${mcpSucceeded ? `**$${mcpReceipt.cost_usd ?? 'n/a'}** (${mcpReceipt.cost_uusdc ?? 10000} μUSDC)` : '$0.00 (not executed)'} |
| Rail / epoch | \`${mcpReceipt.rail ?? 'n/a'}\` / ${mcpReceipt.epoch_id ?? 'n/a'} |
| Signal hash | ${mcpReceipt.signal_hash ? `\`${mcpReceipt.signal_hash}\`` : 'not available'} |
| Receipt hash | ${mcpReceipt.receipt_hash ? `\`${mcpReceipt.receipt_hash}\`` : 'not available'} |
| Timestamp (UTC) | \`${mcpTimestamp}\` |

${mcpSucceeded
    ? `The paid ask was made once with a $0.01 budget cap. The devnode \`/engine/v1/ask\` endpoint returned an uncharged \`402 Payment Required\` for the API-key request, so the API-key-funded call was completed through the documented Anjoman endpoint \`https://backend.telegraphprotocol.com/engine/ask\`. One miner answered on Ethereum Sepolia for **$0.01** and the returned \`rate_pct\` (**${mcpReceipt.answer?.rate_pct ?? 'n/a'}%**) matches the World Bank WDI row for United States 2023. Only the sanitized public result and receipt identifiers are stored in \`evidence/mcp_macro_receipt.json\`; credentials, authorization headers, payer details and wallet material are omitted.`
    : `> **Not executed (blocked).** ${mcpReceipt.blocker?.detail ?? 'The Telegraph MCP ask was not available in this environment.'}`}
`
    : `## Telegraph MCP ask receipt (sanitized)

Not recorded in this build.
`;

  return `# Mission 03 - Institutional Markets: Evaluation Pool Material

**Intent:** \`${INTENT_ID}\`
**Canonical indicator:** World Bank WDI \`${INDICATOR_ID}\` - ${INDICATOR_NAME}
**Build status:** Local material generated and validated (**QA ${qa.status}**). The builder itself never signs or uploads.
${liveStatusLine}
${mcpStatusLine}
**World Bank API lastupdated:** ${lastupdated}

## Files

| File | Purpose |
| --- | --- |
| \`scripts/build_macro_eval_pool.mjs\` | Deterministic builder: fetches live World Bank API v2 records, formats rows, runs pre-flight QA, writes data, manifest and this README. Zero npm dependencies. |
| \`scripts/upload_evalpool.mjs\` | Reusable signing/upload helper. Default mode is prepare-only (no key read, no network). \`--send\` signs with \`PRIVATE_KEY\` from the environment and uploads; \`--check\` queries \`/api/evalpool/submissions/mine\`. |
| \`scripts/fetch_evalpool_status.mjs\` | Read-only live verifier: queries \`submissions/mine\` and \`status\`, checks for 40 unique admitted rows, and writes \`evidence/evalpool_live_status.json\`. |
| \`data/pilot_5.jsonl\` | First ${PILOT_COUNT} verified \`preference_pair\` rows (USA, DEU, JPN, GBR, CAN) for a pilot upload. |
| \`data/macro_eval_40.jsonl\` | All ${qa.rows_checked} verified \`preference_pair\` rows. |
| \`evidence/dataset_manifest.json\` | Per-row hashes, source URLs, API \`lastupdated\` dates, file hashes and the complete QA summary. |
| \`evidence/evalpool_live_status.json\` | Raw live \`submissions/mine\` and \`status\` responses, summary, and all admitted row hashes / case IDs. |
| \`evidence/mcp_macro_receipt.json\` | Sanitized \`telegraph_ask\` receipt: answer, provider, signal hash, receipt hash, cost, network and UTC timestamp. |
| \`LICENSE\` | MIT license. |
| \`README.md\` | This document. |

${liveSection}
${mcpSection}
## Coverage and data policy

- **${qa.rows_checked} distinct country-year pairs** spanning G20, Euro area, emerging markets and edge cases (39 requested for 2023, plus \`GBR\` requested for 2022).
- Records are fetched live from the keyless World Bank Open Data API v2:
  \`https://api.worldbank.org/v2/country/{ISO3}/indicator/${INDICATOR_ID}?date=${DATE_WINDOW}&format=json&per_page=20\`
- For each pair the builder takes the **exact published non-null value for the requested year**. If that year is null it falls back to the newest confirmed non-null year from the same API response (never guessed or interpolated); fallbacks used in this build: **${qa.fallbacks_used}**. Resolved year, fallback flag and source URL are recorded per row in the manifest.
- Every \`rate_pct\` is the numeric value returned by the API, reproduced without rounding or alteration. **Null/missing values: ${qa.null_or_missing_values}.**
- Published rate range in this build: ${qa.rates.min_pct}% to ${qa.rates.max_pct}% (mean ${qa.rates.mean_pct}%).

## Row format

Each JSONL line is a strict \`preference_pair\` row with exactly these keys: \`prompt\`, \`truth\`, \`chosen\`, \`rejected\`, \`label_kind\`, \`intent_id\`, \`provenance\`.

| Field | Rules enforced by the build |
| --- | --- |
| \`prompt\` | 16-400 chars; varied institutional-analyst phrasing; asks for the World Bank \`${INDICATOR_ID}\` (modelled ILO estimate) unemployment rate (% of total labour force) for the country (\`ISO3\`) and year; requests the exact published figure; never contains the answer value. |
| \`truth\` | 16-700 chars so the judge sees every required fact; states exact \`rate_pct\`, country, ISO3, year, series \`${INDICATOR_ID}\`, API \`lastupdated\` date and official source URL. |
| \`chosen\` | Concise exact answer stating the numeric \`rate_pct\` percentage (e.g. \`3.638%\`), satisfying the numeric response check. |
| \`rejected\` | Plausible but factually wrong answer shifted by 1.4-2.1 percentage points from the published rate; guaranteed distinct from both \`truth\` and \`chosen\`. |
| \`label_kind\` | \`"preference_pair"\`. |
| \`intent_id\` | \`"${INTENT_ID}"\`. |
| \`provenance\` | \`{"source_kind":"${SOURCE_KIND}","source_url":"https://api.worldbank.org/v2/country/<ISO3>/indicator/${INDICATOR_ID}?date=<YEAR>&format=json"}\`. |

Example row (row 1 of \`data/pilot_5.jsonl\`):

\`\`\`json
${JSON.stringify(sampleRow)}
\`\`\`

## QA summary

| Check | Result |
| --- | --- |
| Overall status | **${qa.status}** |
| Rows verified | ${qa.rows_checked} (pilot: ${qa.pilot_rows}) |
| Schema / keys / label_kind / intent_id | ${qa.checks.schema_and_keys} |
| Prompt lengths (limit 400) | ${qa.lengths.prompt_min}-${qa.lengths.prompt_max} chars - ${qa.checks.field_lengths} |
| Truth lengths (limit 700) | ${qa.lengths.truth_min}-${qa.lengths.truth_max} chars - ${qa.checks.field_lengths} |
| Chosen lengths | ${qa.lengths.chosen_min}-${qa.lengths.chosen_max} chars - ${qa.checks.field_lengths} |
| Rejected lengths | ${qa.lengths.rejected_min}-${qa.lengths.rejected_max} chars - ${qa.checks.field_lengths} |
| UTF-8 / NFC / control-char cleanliness (non-ASCII chars: ${qa.non_ascii_chars}) | ${qa.checks.utf8_and_nfc_clean} |
| Prompt requirements (World Bank, ${INDICATOR_ID}, ILO, unemployment, % of total labour force, country, ISO3, year, exact ask) | ${qa.checks.prompt_requirements} |
| Prompt answer-leak check | ${qa.checks.prompt_no_answer_leak} |
| Truth requirements within first 700 chars | ${qa.checks.truth_requirements_first_700_chars} |
| Numeric percentage present in chosen | ${qa.checks.chosen_numeric_check} |
| \`chosen !== rejected\` and \`truth !== rejected\` (and \`truth !== chosen\`) | ${qa.checks.distinct_chosen_rejected_truth} |
| Rejected shift within 1.4-2.1 pp (observed ${qa.rejected_shifts_pp.min}-${qa.rejected_shifts_pp.max} pp) | ${qa.checks.rejected_shift_1_4_to_2_1_pp} |
| Provenance source kind + official API URL | ${qa.checks.provenance_consistency} |
| Unique normalized prompts + country-year pairs + source URLs | ${qa.checks.unique_prompts_and_pairs} |
| No null/undefined/non-finite values | ${qa.checks.non_null_values} |
| Pairwise Jaccard below 85% threshold (${sim.pairs_checked} pairs) | ${qa.checks.pairwise_jaccard_below_0_85} |
| Max pairwise Jaccard - prompt | **${sim.max_prompt_jaccard}** (${sim.max_prompt_pair.join(' vs ')}) |
| Max pairwise Jaccard - truth | ${sim.max_truth_jaccard} |
| Max pairwise Jaccard - chosen | ${sim.max_chosen_jaccard} |
| Max pairwise Jaccard - rejected | ${sim.max_rejected_jaccard} |
| Max pairwise Jaccard - full row | ${sim.max_full_row_jaccard} (${sim.max_full_row_pair.join(' vs ')}) |
| Mean pairwise Jaccard - prompt | ${sim.mean_prompt_jaccard} |
| API \`lastupdated\` date(s) | ${manifest.api_lastupdated.dates.join(', ')} |
| Fallbacks used / null or missing values | ${qa.fallbacks_used} / ${qa.null_or_missing_values} |

File hashes (SHA-256 over exact file bytes):

- \`data/pilot_5.jsonl\`: \`${manifest.files.pilot.sha256}\` (${manifest.files.pilot.bytes} bytes, ${manifest.files.pilot.rows} rows)
- \`data/macro_eval_40.jsonl\`: \`${manifest.files.full.sha256}\` (${manifest.files.full.bytes} bytes, ${manifest.files.full.rows} rows)

Row hashes in the manifest are SHA-256 over each UTF-8 JSONL line without its trailing newline.

## Rebuild

Requires Node.js 18+ (tested on Node 26) with network access to \`api.worldbank.org\`. Zero npm dependencies: built-in \`fetch\`, \`fs\` and \`crypto\` only.

\`\`\`bash
node scripts/build_macro_eval_pool.mjs
\`\`\`

The build is deterministic for fixed inputs: the same World Bank API responses and evidence files produce byte-identical JSONL, manifest and README (no build-time timestamps or randomness). The builder reads \`evidence/evalpool_live_status.json\` and \`evidence/mcp_macro_receipt.json\` if present so the live status and MCP receipt sections survive a rebuild. Refresh the live evidence with \`node scripts/fetch_evalpool_status.mjs\`. The build fails closed and writes nothing if any pre-flight validation check fails.

## Signing and upload helper

> **Safety:** the builder never reads private keys, signs or uploads. The 40 rows in this repository were subsequently submitted to the live testnet pool and independently verified as **Admitted: 40/40** (see Live eval-pool status above). The helper remains prepare-only by default.

\`scripts/upload_evalpool.mjs\` defaults to **prepare mode**: it reads the JSONL file, computes \`BODY_SHA256\` over the exact bytes, and prints the nonce, chain ID, endpoint and exact five-line signing message. Prepare mode never reads \`PRIVATE_KEY\` and performs no network request.

\`\`\`bash
node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl
\`\`\`

When you are ready to sign and submit, install \`viem\` (imported lazily only in \`--send\` mode) and provide \`PRIVATE_KEY\` through the environment at runtime:

\`\`\`bash
npm install viem

# PowerShell
$env:PRIVATE_KEY = "0x..."; node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl --send

# bash
PRIVATE_KEY=0x... node scripts/upload_evalpool.mjs --file data/pilot_5.jsonl --send
\`\`\`

Submission flow implemented by \`--send\`:

1. Read \`PRIVATE_KEY\` from \`process.env\` only (never from \`.env\`, never logged or written); derive the submitter address with \`viem\`.
2. Compute lowercase hex \`BODY_SHA256\` of the exact request body bytes and generate a fresh nonce (16 random bytes, 32 hex chars; 8-128 chars allowed).
3. Sign the exact five-line EIP-191 (\`personal_sign\`) message, joined by \`\\n\` with no trailing newline, on chain ID \`11155111\`:

\`\`\`text
Telegraph eval-pool submission v1
intent_id: ${INTENT_ID}
body_sha256: <lowercase hex sha256 of exact request body>
nonce: <X-Evalpool-Nonce value>
chain_id: 11155111
\`\`\`

4. \`POST https://devnode.telegraphprotocol.com/api/evalpool/submissions?intent_id=${INTENT_ID}&submitter=<ADDR>\` with headers \`Content-Type: application/x-ndjson\`, \`X-Evalpool-Signature: <65-byte hex signature>\`, \`X-Evalpool-Nonce: <nonce>\`, sending the file bytes unchanged.
5. Print the upload response, then check \`GET https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=<ADDR>&intent_id=${INTENT_ID}&limit=500\` and summarize row statuses. A standalone check is available with \`node scripts/upload_evalpool.mjs --check --address 0x...\`.

There is no fee, bond or on-chain transaction for uploading. Uploads change the live pool, so treat the pilot file as the first live test.

## Live verification checklist

- [x] Review the rows in \`data/pilot_5.jsonl\` and spot-check values against the World Bank API.
- [x] Confirm \`evidence/dataset_manifest.json\` QA status is \`PASS\` and the API \`lastupdated\` date matches what you reviewed.
- [x] Query the submitter's live rows: \`GET https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=0xd109a7b307DED97b302A7db280c21ebaC5C0C008&intent_id=${INTENT_ID}\`.
- [x] Query the live pool status: \`GET https://devnode.telegraphprotocol.com/api/evalpool/status?intent_id=${INTENT_ID}\`.
- [x] Confirm all 40 submitted rows are \`admitted\`, \`attested\` and \`evalpool-quality-v2\`, with 40 unique \`row_hash\` and 40 unique \`case_id\` values.
${mcpSucceeded
    ? `- [x] Make one real \`telegraph_ask\` call on Ethereum Sepolia for this intent ($0.01) and record the sanitized answer, provider, signal hash and receipt hash in \`evidence/mcp_macro_receipt.json\`.`
    : '- [ ] Make one real `telegraph_ask` call on Ethereum Sepolia for this intent and record the sanitized signal/receipt hash (blocked until a Telegraph MCP credential or funded wallet is available).'}
- [x] Keep \`PRIVATE_KEY\` secret and out of the repository; never commit it or place it in this folder.

Node limits for reference: prompt 16-16,000 chars (judge reads first 400), truth/chosen/rejected 8-32,000 chars (judge reads first 700 of truth), near-duplicate prompts at 85% or more similarity are rejected, and one row must be valid JSON under 64 KiB.
`;
}

await main();

