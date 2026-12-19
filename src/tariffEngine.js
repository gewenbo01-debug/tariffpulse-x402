/**
 * Zero-API-Key USITC HTS Lookup, Duty Rate Parser, FTA Special Program Matcher,
 * 22-Country De Minimis / Import VAT Table, Live ECB FX & Multi-SKU Landed Cost Engine.
 */

import crypto from "node:crypto";
import {
  DEFAULT_DESTINATION,
  DEFAULT_HTS_QUERY,
  DEFAULT_ORIGIN,
  FRANKFURTER_LATEST_URL,
  USER_AGENT,
  USITC_SEARCH_URL,
} from "./config.js";

const CACHE = new Map();
const HTS_CACHE_TTL_MS = 5 * 60 * 1000;
const FX_CACHE_TTL_MS = 15 * 60 * 1000;

export const FTA_PROGRAM_MAP = {
  AU: { code: "AU", name: "US-Australia FTA" },
  BH: { code: "BH", name: "US-Bahrain FTA" },
  CL: { code: "CL", name: "US-Chile FTA" },
  CO: { code: "CO", name: "US-Colombia TPA" },
  IL: { code: "IL", name: "US-Israel FTA" },
  JO: { code: "JO", name: "US-Jordan FTA" },
  KR: { code: "KR", name: "KORUS (US-Korea FTA)" },
  MA: { code: "MA", name: "US-Morocco FTA" },
  OM: { code: "OM", name: "US-Oman FTA" },
  PA: { code: "PA", name: "US-Panama TPA" },
  PE: { code: "PE", name: "US-Peru TPA" },
  SG: { code: "SG", name: "US-Singapore FTA" },
  JP: { code: "JP", name: "US-Japan Trade Agreement" },
  CA: { code: "S", name: "USMCA (Canada)" },
  MX: { code: "S", name: "USMCA (Mexico)" },
  CR: { code: "P", name: "CAFTA-DR (Costa Rica)" },
  DO: { code: "P", name: "CAFTA-DR (Dominican Republic)" },
  SV: { code: "P", name: "CAFTA-DR (El Salvador)" },
  GT: { code: "P", name: "CAFTA-DR (Guatemala)" },
  HN: { code: "P", name: "CAFTA-DR (Honduras)" },
  NI: { code: "P", name: "CAFTA-DR (Nicaragua)" },
};

export const COLUMN_2_COUNTRIES = new Set(["CU", "KP", "RU", "BY"]);
export const SECTION_301_ORIGINS = new Set(["CN", "HK"]);

export const COUNTRY_DE_MINIMIS = {
  US: { country: "United States", currency: "USD", dutyDeMinimisUsd: 800, vatRatePct: 0, note: "Formal entry > $2,500; Section 321 $800 excluded for CN/HK Chapter 99 goods" },
  GB: { country: "United Kingdom", currency: "GBP", dutyDeMinimisUsd: 173, vatRatePct: 20, vatAppliesFromUsd: 0, note: "£135 duty threshold; 20% VAT collected from £0 at point of sale" },
  DE: { country: "Germany (EU IOSS)", currency: "EUR", dutyDeMinimisUsd: 160, vatRatePct: 19, vatAppliesFromUsd: 0, note: "€150 duty relief (IOSS); 19% Einfuhrumsatzsteuer applies from €0" },
  FR: { country: "France (EU IOSS)", currency: "EUR", dutyDeMinimisUsd: 160, vatRatePct: 20, vatAppliesFromUsd: 0, note: "€150 duty relief (IOSS); 20% TVA applies from €0" },
  NL: { country: "Netherlands (EU IOSS)", currency: "EUR", dutyDeMinimisUsd: 160, vatRatePct: 21, vatAppliesFromUsd: 0, note: "€150 duty relief (IOSS); 21% BTW applies from €0" },
  IT: { country: "Italy (EU IOSS)", currency: "EUR", dutyDeMinimisUsd: 160, vatRatePct: 22, vatAppliesFromUsd: 0, note: "€150 duty relief (IOSS); 22% IVA applies from €0" },
  ES: { country: "Spain (EU IOSS)", currency: "EUR", dutyDeMinimisUsd: 160, vatRatePct: 21, vatAppliesFromUsd: 0, note: "€150 duty relief (IOSS); 21% IVA applies from €0" },
  CA: { country: "Canada", currency: "CAD", dutyDeMinimisUsd: 105, vatRatePct: 5, vatAppliesFromUsd: 28, note: "CAD 150 courier duty threshold (CUSMA); CAD 40 tax threshold (GST 5%+)" },
  AU: { country: "Australia", currency: "AUD", dutyDeMinimisUsd: 650, vatRatePct: 10, vatAppliesFromUsd: 0, note: "AUD 1,000 duty threshold; 10% GST applies to B2C low-value imports from AUD 0" },
  JP: { country: "Japan", currency: "JPY", dutyDeMinimisUsd: 65, vatRatePct: 10, vatAppliesFromUsd: 65, note: "¥10,000 customs value exemption (60% of retail for personal); 10% JCT above threshold" },
  SG: { country: "Singapore", currency: "SGD", dutyDeMinimisUsd: 295, vatRatePct: 9, vatAppliesFromUsd: 0, note: "SGD 400 CIF duty threshold; 9% GST applies via OVR from SGD 0" },
  KR: { country: "South Korea", currency: "KRW", dutyDeMinimisUsd: 150, vatRatePct: 10, vatAppliesFromUsd: 150, note: "$150 general ($200 from US); 10% VAT above threshold" },
  BR: { country: "Brazil", currency: "BRL", dutyDeMinimisUsd: 0, vatRatePct: 17, vatAppliesFromUsd: 0, note: "Remessa Conforme: 20% federal duty <=$50 / 60% >$50 + ~17% ICMS state VAT" },
  MX: { country: "Mexico", currency: "MXN", dutyDeMinimisUsd: 50, vatRatePct: 16, vatAppliesFromUsd: 50, note: "$50 courier exemption; 16% IVA + simplified global rate above" },
  IN: { country: "India", currency: "INR", dutyDeMinimisUsd: 0, vatRatePct: 18, vatAppliesFromUsd: 0, note: "No commercial de minimis; BCD + SWS + 18% IGST on CIF + duty" },
  AE: { country: "UAE", currency: "AED", dutyDeMinimisUsd: 82, vatRatePct: 5, vatAppliesFromUsd: 82, note: "AED 300 threshold; standard 5% customs duty + 5% VAT" },
  SA: { country: "Saudi Arabia", currency: "SAR", dutyDeMinimisUsd: 266, vatRatePct: 15, vatAppliesFromUsd: 0, note: "SAR 1,000 duty threshold; 15% VAT applies to commercial shipments" },
  CH: { country: "Switzerland", currency: "CHF", dutyDeMinimisUsd: 70, vatRatePct: 8.1, vatAppliesFromUsd: 70, note: "Industrial goods duty-free since 2024; 8.1% VAT if tax > CHF 5" },
  NO: { country: "Norway (VOEC)", currency: "NOK", dutyDeMinimisUsd: 280, vatRatePct: 25, vatAppliesFromUsd: 0, note: "NOK 3,000 VOEC duty relief; 25% MVA applies from NOK 0" },
  NZ: { country: "New Zealand", currency: "NZD", dutyDeMinimisUsd: 590, vatRatePct: 15, vatAppliesFromUsd: 0, note: "NZD 1,000 duty threshold; 15% GST applies from NZD 0" },
  MY: { country: "Malaysia", currency: "MYR", dutyDeMinimisUsd: 110, vatRatePct: 10, vatAppliesFromUsd: 0, note: "MYR 500 LVG; 10% Low-Value Goods sales tax applies <= MYR 500" },
  TH: { country: "Thailand", currency: "THB", dutyDeMinimisUsd: 0, vatRatePct: 7, vatAppliesFromUsd: 0, note: "THB 1,500 VAT exemption ended 2024; 7% VAT applies from THB 1" },
};

export const OFFLINE_FX_RATES = {
  USD: 1,
  EUR: 0.934,
  GBP: 0.781,
  CNY: 6.704,
  CAD: 1.444,
  JPY: 161.5,
  AUD: 1.56,
  SGD: 1.35,
  KRW: 1435,
  BRL: 6.08,
  MXN: 20.2,
  INR: 85.1,
  CHF: 0.895,
  NOK: 11.2,
  NZD: 1.72,
  MYR: 4.46,
  THB: 34.4,
  AED: 3.6725,
  SAR: 3.75,
};

function cacheGet(key) {
  const hit = CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    CACHE.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value, ttlMs) {
  CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function sha256(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
}

export function cleanHtsCode(raw) {
  return String(raw || "").trim().replace(/[^0-9.]/g, "");
}

export function getParent8DigitHts(htsno) {
  const digits = String(htsno || "").replace(/\D/g, "");
  if (digits.length >= 10) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return null;
}

export function parseDutyRate(rateStr) {
  const raw = String(rateStr || "").trim();
  if (!raw) {
    return { raw: "", isFree: false, adValoremPct: 0, specificUsdPerKg: 0, specificUsdPerUnit: 0, unparsedNote: null };
  }
  if (/^free$/i.test(raw)) {
    return { raw, isFree: true, adValoremPct: 0, specificUsdPerKg: 0, specificUsdPerUnit: 0, unparsedNote: null };
  }
  let adValoremPct = 0;
  let specificUsdPerKg = 0;
  let specificUsdPerUnit = 0;

  const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) adValoremPct = Number(pctMatch[1]);

  const centsKgMatch = raw.match(/(\d+(?:\.\d+)?)\s*¢\s*\/\s*kg/i);
  if (centsKgMatch) specificUsdPerKg = Number(centsKgMatch[1]) / 100;

  const usdKgMatch = raw.match(/\$\s*(\d+(?:\.\d+)?)\s*\/\s*kg/i);
  if (usdKgMatch) specificUsdPerKg = Number(usdKgMatch[1]);

  const centsUnitMatch = raw.match(/(\d+(?:\.\d+)?)\s*¢\s*\/\s*(?:no\.?|each|unit|prs?\.?|doz\.?)/i);
  if (centsUnitMatch) specificUsdPerUnit = Number(centsUnitMatch[1]) / 100;

  const usdUnitMatch = raw.match(/\$\s*(\d+(?:\.\d+)?)\s*\/\s*(?:no\.?|each|unit|prs?\.?|doz\.?)/i);
  if (usdUnitMatch) specificUsdPerUnit = Number(usdUnitMatch[1]);

  const unparsedNote =
    !pctMatch && !centsKgMatch && !usdKgMatch && !centsUnitMatch && !usdUnitMatch
      ? `Complex or chapter-99 reference rate: ${raw}`
      : null;

  return {
    raw,
    isFree: adValoremPct === 0 && specificUsdPerKg === 0 && specificUsdPerUnit === 0 && !unparsedNote,
    adValoremPct,
    specificUsdPerKg,
    specificUsdPerUnit,
    unparsedNote,
  };
}

export function parseSpecialPrograms(specialStr) {
  const raw = String(specialStr || "").trim();
  if (!raw) return { raw: "", freeCodes: [], reducedClauses: [] };
  const freeCodes = [];
  const freeMatch = raw.match(/Free\s*\(([^)]+)\)/i);
  if (freeMatch) {
    for (const token of freeMatch[1].split(/[,;\s]+/)) {
      const cleaned = token.trim().toUpperCase();
      if (cleaned) freeCodes.push(cleaned);
    }
  }
  return { raw, freeCodes };
}

export function enrichHtsRowsWithInheritance(rows) {
  const parentRates = new Map();
  for (const row of rows) {
    const code = String(row.htsno || "").trim();
    const digits = code.replace(/\D/g, "");
    if (digits.length === 8 && (row.general || row.special || row.other)) {
      parentRates.set(code, {
        general: row.general || "",
        special: row.special || "",
        other: row.other || "",
        parentHtsno: code,
      });
    }
  }

  return rows.map((row) => {
    const code = String(row.htsno || "").trim();
    const parentCode = getParent8DigitHts(code);
    const parent = parentCode ? parentRates.get(parentCode) : null;
    const inherited = Boolean(!row.general && parent?.general);
    const general = String(row.general || parent?.general || "").trim();
    const special = String(row.special || parent?.special || "").trim();
    const other = String(row.other || parent?.other || "").trim();
    const parsedGeneral = parseDutyRate(general);
    const parsedCol2 = parseDutyRate(other);
    const specialParsed = parseSpecialPrograms(special);
    return {
      htsno: code,
      indent: Number(row.indent || 0),
      description: String(row.description || "").trim(),
      units: Array.isArray(row.units) ? row.units : [],
      generalRate: general || null,
      specialRate: special || null,
      column2Rate: other || null,
      inheritedFrom8Digit: inherited ? parentCode : null,
      parsedGeneral,
      parsedColumn2: parsedCol2,
      ftaFreeProgramCodes: specialParsed.freeCodes,
      footnotesCount: Array.isArray(row.footnotes) ? row.footnotes.length : 0,
    };
  });
}

async function fetchJson(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchUsitcHts(query, { maxResults = 12 } = {}) {
  const cleaned = String(query || "").trim();
  const cacheKey = `hts:${cleaned.toLowerCase()}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached.slice(0, maxResults);

  let rawRows = await fetchJson(`${USITC_SEARCH_URL}?keyword=${encodeURIComponent(cleaned)}`);
  if (!Array.isArray(rawRows)) rawRows = [];

  // Expand 4/6-digit headings if none of the initial rows carry a general rate
  const hasDutiable = rawRows.some((r) => Boolean(r.general));
  if (!hasDutiable && rawRows.length > 0) {
    const heading = rawRows.find((r) => r.htsno && !String(r.htsno).startsWith("99"))?.htsno;
    if (heading) {
      const expanded = await fetchJson(`${USITC_SEARCH_URL}?keyword=${encodeURIComponent(heading)}`);
      if (Array.isArray(expanded) && expanded.length > 0) {
        const seen = new Set(rawRows.map((r) => `${r.htsno}:${r.description}`));
        for (const item of expanded) {
          const k = `${item.htsno}:${item.description}`;
          if (!seen.has(k)) {
            rawRows.push(item);
            seen.add(k);
          }
        }
      }
    }
  }

  // If user queried a 10-digit code directly and parent 8-digit rate isn't in rawRows, fetch parent 8-digit
  const parent8 = getParent8DigitHts(cleaned);
  if (parent8 && !rawRows.some((r) => String(r.htsno || "").trim() === parent8)) {
    const parentRows = await fetchJson(`${USITC_SEARCH_URL}?keyword=${encodeURIComponent(parent8)}`).catch(() => []);
    if (Array.isArray(parentRows)) {
      rawRows = [...parentRows, ...rawRows];
    }
  }

  const enriched = enrichHtsRowsWithInheritance(rawRows);
  cacheSet(cacheKey, enriched, HTS_CACHE_TTL_MS);
  return enriched.slice(0, maxResults);
}

export async function fetchFxRates(base = "USD") {
  const b = String(base || "USD").toUpperCase();
  const cacheKey = `fx:${b}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  try {
    const data = await fetchJson(`${FRANKFURTER_LATEST_URL}?base=${encodeURIComponent(b)}`, 6000);
    if (data && data.rates) {
      const out = {
        source: "Frankfurter ECB EuroFX",
        base: b,
        date: data.date,
        rates: { [b]: 1, ...data.rates },
        live: true,
      };
      cacheSet(cacheKey, out, FX_CACHE_TTL_MS);
      return out;
    }
  } catch {
    // Fallback below
  }
  return {
    source: "Calibrated Offline ECB Reference",
    base: "USD",
    date: "2026-12-18",
    rates: OFFLINE_FX_RATES,
    live: false,
  };
}

export function validateLookupParams(params = {}) {
  const q = String(params.query || params.hts || "").trim();
  if (!q || q.length < 2 || q.length > 80) {
    return { ok: false, error: "query (HTS code or product keyword) must be 2-80 characters." };
  }
  const limit = params.limit !== undefined ? Number(params.limit) : 10;
  if (!Number.isFinite(limit) || limit < 1 || limit > 25) {
    return { ok: false, error: "limit must be between 1 and 25." };
  }
  return { ok: true, query: q, limit: Math.floor(limit) };
}

export function validateDutyParams(params = {}) {
  const q = String(params.query || params.hts || "").trim();
  if (!q || q.length < 2 || q.length > 80) {
    return { ok: false, error: "query (HTS code or keyword) must be 2-80 characters." };
  }
  const origin = String(params.originCountry || params.origin || DEFAULT_ORIGIN).trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(origin)) {
    return { ok: false, error: "originCountry must be a 2-letter ISO code (e.g. VN, MX, CN, DE)." };
  }
  const dest = String(params.destinationCountry || params.destination || DEFAULT_DESTINATION).trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(dest)) {
    return { ok: false, error: "destinationCountry must be a 2-letter ISO code (e.g. US, GB, DE, CA)." };
  }
  const valueUsd = params.customsValueUsd !== undefined ? Number(params.customsValueUsd) : 1000;
  if (!Number.isFinite(valueUsd) || valueUsd <= 0 || valueUsd > 50_000_000) {
    return { ok: false, error: "customsValueUsd must be > 0 and <= 50,000,000." };
  }
  const quantity = params.quantity !== undefined ? Number(params.quantity) : 100;
  const weightKg = params.weightKg !== undefined ? Number(params.weightKg) : 25;
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(weightKg) || weightKg < 0) {
    return { ok: false, error: "quantity must be > 0 and weightKg must be >= 0." };
  }
  const mode = String(params.transportMode || "air").toLowerCase();
  if (!["ocean", "air", "express"].includes(mode)) {
    return { ok: false, error: "transportMode must be ocean, air, or express." };
  }
  return { ok: true, query: q, origin, dest, valueUsd, quantity, weightKg, mode };
}

export function validateLandedCostParams(params = {}) {
  const skus = params.skus;
  if (!Array.isArray(skus) || skus.length < 1 || skus.length > 25) {
    return { ok: false, error: "skus must be a non-empty array of 1-25 SKU objects." };
  }
  for (let i = 0; i < skus.length; i++) {
    const item = skus[i];
    if (!item || typeof item !== "object") return { ok: false, error: `skus[${i}] must be an object.` };
    const q = String(item.hts || item.query || item.description || "").trim();
    if (q.length < 2) return { ok: false, error: `skus[${i}] needs hts or description (>=2 chars).` };
    if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) {
      return { ok: false, error: `skus[${i}].quantity must be > 0.` };
    }
    if (!Number.isFinite(Number(item.unitValueUsd)) || Number(item.unitValueUsd) <= 0) {
      return { ok: false, error: `skus[${i}].unitValueUsd must be > 0.` };
    }
    if (item.weightKg !== undefined && (!Number.isFinite(Number(item.weightKg)) || Number(item.weightKg) < 0)) {
      return { ok: false, error: `skus[${i}].weightKg must be >= 0.` };
    }
  }
  const method = String(params.allocationMethod || "value").toLowerCase();
  if (!["value", "weight", "hybrid", "unit"].includes(method)) {
    return { ok: false, error: "allocationMethod must be value, weight, hybrid, or unit." };
  }
  const mode = String(params.transportMode || "ocean").toLowerCase();
  if (!["ocean", "air", "express"].includes(mode)) {
    return { ok: false, error: "transportMode must be ocean, air, or express." };
  }
  return { ok: true };
}

function selectPrimaryDutiableLine(rows, query) {
  const cleaned = cleanHtsCode(query);
  const exact = rows.find((r) => r.htsno === cleaned && r.generalRate);
  if (exact) return exact;
  const dutiable = rows.find((r) => r.generalRate && !r.htsno.startsWith("99"));
  if (dutiable) return dutiable;
  return rows.find((r) => r.generalRate) || rows[0] || null;
}

export function computeDutyBreakdown({
  htsLine,
  originCountry = DEFAULT_ORIGIN,
  destinationCountry = DEFAULT_DESTINATION,
  customsValueUsd = 1000,
  quantity = 100,
  weightKg = 25,
  transportMode = "air",
  freightUsd = 0,
  insuranceUsd = 0,
}) {
  const origin = String(originCountry).toUpperCase();
  const dest = String(destinationCountry).toUpperCase();
  const ftaInfo = FTA_PROGRAM_MAP[origin] || null;
  const isCol2 = COLUMN_2_COUNTRIES.has(origin);
  const isSec301Origin = SECTION_301_ORIGINS.has(origin);

  const freeSet = new Set(htsLine?.ftaFreeProgramCodes || []);
  const ftaQualified = Boolean(ftaInfo && freeSet.has(ftaInfo.code));

  let activeColumn = "Column 1 General (NTR/MFN)";
  let rateObj = htsLine?.parsedGeneral || parseDutyRate("0%");
  if (isCol2 && htsLine?.parsedColumn2?.raw) {
    activeColumn = "Column 2 Statutory (Non-NTR)";
    rateObj = htsLine.parsedColumn2;
  } else if (ftaQualified) {
    activeColumn = `Column 1 Special (${ftaInfo.name}, code ${ftaInfo.code})`;
    rateObj = parseDutyRate("Free");
  }

  const destRule = COUNTRY_DE_MINIMIS[dest] || {
    country: dest,
    currency: "USD",
    dutyDeMinimisUsd: 0,
    vatRatePct: 0,
    vatAppliesFromUsd: 0,
    note: "Standard customs assessment",
  };

  const underDeMinimis =
    destRule.dutyDeMinimisUsd > 0 &&
    customsValueUsd <= destRule.dutyDeMinimisUsd &&
    !(dest === "US" && isSec301Origin);

  let baseDutyUsd = 0;
  if (!underDeMinimis) {
    baseDutyUsd =
      customsValueUsd * (rateObj.adValoremPct / 100) +
      weightKg * rateObj.specificUsdPerKg +
      quantity * rateObj.specificUsdPerUnit;
  }
  baseDutyUsd = round2(baseDutyUsd);

  const formalEntry = dest === "US" && customsValueUsd > 2500;
  const mpfUsd = formalEntry ? round2(Math.min(634.62, Math.max(32.71, customsValueUsd * 0.003464))) : 0;
  const hmfUsd = dest === "US" && transportMode === "ocean" ? round2(customsValueUsd * 0.00125) : 0;

  const cifValueUsd = round2(customsValueUsd + freightUsd + insuranceUsd);
  const vatBaseUsd = round2(cifValueUsd + baseDutyUsd);
  const vatApplies =
    destRule.vatRatePct > 0 &&
    (destRule.vatAppliesFromUsd === 0 || customsValueUsd > (destRule.vatAppliesFromUsd ?? 0));
  const importVatUsd = vatApplies ? round2(vatBaseUsd * (destRule.vatRatePct / 100)) : 0;

  const totalCustomsAndTaxUsd = round2(baseDutyUsd + mpfUsd + hmfUsd + importVatUsd);

  return {
    originCountry: origin,
    destinationCountry: dest,
    activeColumn,
    appliedRate: rateObj.raw || "Free",
    ftaProgram: ftaInfo ? { ...ftaInfo, eligibleInSchedule: ftaQualified } : null,
    section301ReviewRequired: dest === "US" && isSec301Origin,
    column2Applied: isCol2,
    deMinimis: {
      thresholdUsd: destRule.dutyDeMinimisUsd,
      dutyExemptByDeMinimis: underDeMinimis,
      note: destRule.note,
    },
    customsValueUsd: round2(customsValueUsd),
    cifValueUsd,
    baseDutyUsd,
    mpfUsd,
    hmfUsd,
    importVatRatePct: vatApplies ? destRule.vatRatePct : 0,
    importVatUsd,
    totalCustomsAndTaxUsd,
  };
}

export async function runHtsLookup(params = {}) {
  const checked = validateLookupParams(params);
  if (!checked.ok) throw new Error(checked.error);
  if (params.sample === true) return getSampleLookup();

  const matches = await searchUsitcHts(checked.query, { maxResults: checked.limit });
  const primary = selectPrimaryDutiableLine(matches, checked.query);
  const result = {
    source: "USITC Harmonized Tariff Schedule Reststop API",
    fetchedAt: new Date().toISOString(),
    query: checked.query,
    totalReturned: matches.length,
    primaryMatch: primary,
    matches,
  };
  return { ...result, auditHash: sha256({ query: result.query, total: result.totalReturned, primary: primary?.htsno }) };
}

export async function runDutyCalculation(params = {}) {
  const checked = validateDutyParams(params);
  if (!checked.ok) throw new Error(checked.error);
  if (params.sample === true) return getSampleDuty();

  const [matches, fx] = await Promise.all([
    searchUsitcHts(checked.query, { maxResults: 12 }),
    fetchFxRates("USD"),
  ]);
  const primary = selectPrimaryDutiableLine(matches, checked.query);
  if (!primary) {
    throw new Error(`No USITC HTS tariff line matched query: ${checked.query}`);
  }

  const breakdown = computeDutyBreakdown({
    htsLine: primary,
    originCountry: checked.origin,
    destinationCountry: checked.dest,
    customsValueUsd: checked.valueUsd,
    quantity: checked.quantity,
    weightKg: checked.weightKg,
    transportMode: checked.mode,
    freightUsd: Number(params.freightUsd || 0),
    insuranceUsd: Number(params.insuranceUsd || 0),
  });

  const targetCurrency = String(params.targetCurrency || COUNTRY_DE_MINIMIS[checked.dest]?.currency || "USD").toUpperCase();
  const fxRate = Number(fx.rates?.[targetCurrency] || 1);

  const payload = {
    source: "USITC HTS + Frankfurter ECB FX",
    fetchedAt: new Date().toISOString(),
    query: checked.query,
    matchedHts: {
      htsno: primary.htsno,
      description: primary.description,
      units: primary.units,
      generalRate: primary.generalRate,
      specialRate: primary.specialRate,
      column2Rate: primary.column2Rate,
      inheritedFrom8Digit: primary.inheritedFrom8Digit,
    },
    breakdown,
    fx: {
      base: "USD",
      targetCurrency,
      rate: round4(fxRate),
      date: fx.date,
      totalCustomsAndTaxLocal: round2(breakdown.totalCustomsAndTaxUsd * fxRate),
      fxLive: fx.live,
    },
  };
  return { ...payload, auditHash: sha256(payload.breakdown) };
}

export async function runLandedCostAllocation(params = {}) {
  const checked = validateLandedCostParams(params);
  if (!checked.ok) throw new Error(checked.error);
  if (params.sample === true) return getSampleLandedCost();

  const dest = String(params.destinationCountry || DEFAULT_DESTINATION).toUpperCase();
  const freightUsd = Math.max(0, Number(params.freightUsd || 0));
  const insuranceUsd = Math.max(0, Number(params.insuranceUsd || 0));
  const allocationMethod = String(params.allocationMethod || "value").toLowerCase();
  const transportMode = String(params.transportMode || "ocean").toLowerCase();
  const targetMarginPct = Math.min(90, Math.max(0, Number(params.targetMarginPct ?? 35)));

  const resolvedLines = await Promise.all(
    params.skus.map(async (item, idx) => {
      const q = String(item.hts || item.query || item.description).trim();
      const matches = await searchUsitcHts(q, { maxResults: 8 });
      const primary = selectPrimaryDutiableLine(matches, q);
      const qty = Number(item.quantity);
      const unitValueUsd = Number(item.unitValueUsd);
      const fobValueUsd = round2(qty * unitValueUsd);
      const weightKg = Number(item.weightKg ?? 0);
      return {
        sku: String(item.sku || `SKU-${idx + 1}`),
        description: String(item.description || primary?.description || q),
        originCountry: String(item.originCountry || params.originCountry || DEFAULT_ORIGIN).toUpperCase(),
        quantity: qty,
        unitValueUsd: round2(unitValueUsd),
        fobValueUsd,
        weightKg: round2(weightKg),
        htsLine: primary,
      };
    })
  );

  const fx = await fetchFxRates("USD");
  const totalFobUsd = round2(resolvedLines.reduce((s, r) => s + r.fobValueUsd, 0));
  const totalWeightKg = round2(resolvedLines.reduce((s, r) => s + r.weightKg, 0));
  const totalUnits = resolvedLines.reduce((s, r) => s + r.quantity, 0);

  // Shipment-level MPF/HMF calculated on total shipment customs value for US formal entries
  const formalShipment = dest === "US" && totalFobUsd > 2500;
  const shipmentMpfUsd = formalShipment ? round2(Math.min(634.62, Math.max(32.71, totalFobUsd * 0.003464))) : 0;
  const shipmentHmfUsd = dest === "US" && transportMode === "ocean" ? round2(totalFobUsd * 0.00125) : 0;

  const skuAllocations = resolvedLines.map((line) => {
    const valShare = totalFobUsd > 0 ? line.fobValueUsd / totalFobUsd : 1 / resolvedLines.length;
    const wtShare = totalWeightKg > 0 ? line.weightKg / totalWeightKg : valShare;
    const unitShare = totalUnits > 0 ? line.quantity / totalUnits : valShare;

    let share = valShare;
    if (allocationMethod === "weight") share = wtShare;
    else if (allocationMethod === "hybrid") share = (valShare + wtShare) / 2;
    else if (allocationMethod === "unit") share = unitShare;

    const allocatedFreightUsd = round2(freightUsd * share);
    const allocatedInsuranceUsd = round2(insuranceUsd * share);
    const allocatedMpfUsd = round2(shipmentMpfUsd * valShare);
    const allocatedHmfUsd = round2(shipmentHmfUsd * valShare);

    const dutyCalc = computeDutyBreakdown({
      htsLine: line.htsLine,
      originCountry: line.originCountry,
      destinationCountry: dest,
      customsValueUsd: line.fobValueUsd,
      quantity: line.quantity,
      weightKg: line.weightKg,
      transportMode,
      freightUsd: allocatedFreightUsd,
      insuranceUsd: allocatedInsuranceUsd,
    });

    const totalLandedUsd = round2(
      line.fobValueUsd +
        allocatedFreightUsd +
        allocatedInsuranceUsd +
        dutyCalc.baseDutyUsd +
        allocatedMpfUsd +
        allocatedHmfUsd +
        dutyCalc.importVatUsd
    );
    const landedCostPerUnitUsd = round4(totalLandedUsd / line.quantity);
    const suggestedRetailPriceUsd = round2(landedCostPerUnitUsd / (1 - targetMarginPct / 100));

    return {
      sku: line.sku,
      description: line.description,
      originCountry: line.originCountry,
      matchedHts: line.htsLine?.htsno || null,
      appliedRate: dutyCalc.appliedRate,
      activeColumn: dutyCalc.activeColumn,
      section301ReviewRequired: dutyCalc.section301ReviewRequired,
      quantity: line.quantity,
      fobValueUsd: line.fobValueUsd,
      allocatedFreightUsd,
      allocatedInsuranceUsd,
      baseDutyUsd: dutyCalc.baseDutyUsd,
      allocatedMpfUsd,
      allocatedHmfUsd,
      importVatUsd: dutyCalc.importVatUsd,
      totalLandedUsd,
      landedCostPerUnitUsd,
      suggestedRetailPriceUsd,
    };
  });

  const totalDutiesUsd = round2(skuAllocations.reduce((s, r) => s + r.baseDutyUsd, 0));
  const totalVatUsd = round2(skuAllocations.reduce((s, r) => s + r.importVatUsd, 0));
  const grandTotalLandedUsd = round2(skuAllocations.reduce((s, r) => s + r.totalLandedUsd, 0));
  const targetCurrency = String(params.targetCurrency || COUNTRY_DE_MINIMIS[dest]?.currency || "USD").toUpperCase();
  const fxRate = Number(fx.rates?.[targetCurrency] || 1);

  const payload = {
    source: "USITC HTS + CBP MPF/HMF + 22-Country VAT/De Minimis + Frankfurter ECB FX",
    fetchedAt: new Date().toISOString(),
    destinationCountry: dest,
    transportMode,
    allocationMethod,
    targetMarginPct,
    totals: {
      skuCount: skuAllocations.length,
      totalUnits,
      totalFobUsd,
      freightUsd: round2(freightUsd),
      insuranceUsd: round2(insuranceUsd),
      totalDutiesUsd,
      shipmentMpfUsd,
      shipmentHmfUsd,
      totalImportVatUsd: totalVatUsd,
      grandTotalLandedUsd,
      effectiveDutyPlusTaxPct: totalFobUsd > 0 ? round2(((totalDutiesUsd + shipmentMpfUsd + shipmentHmfUsd + totalVatUsd) / totalFobUsd) * 100) : 0,
      targetCurrency,
      fxRate: round4(fxRate),
      grandTotalLandedLocal: round2(grandTotalLandedUsd * fxRate),
    },
    skuAllocations,
  };
  return { ...payload, auditHash: sha256(payload.totals) };
}

export function getSampleLookup() {
  return {
    sample: true,
    source: "USITC Harmonized Tariff Schedule Reststop API (Sample)",
    fetchedAt: "2026-12-20T00:00:00.000Z",
    query: DEFAULT_HTS_QUERY,
    totalReturned: 3,
    primaryMatch: {
      htsno: "6109.10.00",
      description: "T-shirts, singlets, tank tops and similar garments, knitted or crocheted: Of cotton",
      units: ["doz.", "kg"],
      generalRate: "16.5%",
      specialRate: "Free (AU,BH,CL,CO,IL,JO,KR,MA,OM,P,PA,PE,S,SG)",
      column2Rate: "90%",
      inheritedFrom8Digit: null,
      ftaFreeProgramCodes: ["AU", "BH", "CL", "CO", "IL", "JO", "KR", "MA", "OM", "P", "PA", "PE", "S", "SG"],
    },
    matches: [
      {
        htsno: "6109.10.00",
        description: "Of cotton",
        generalRate: "16.5%",
        specialRate: "Free (AU,BH,CL,CO,IL,JO,KR,MA,OM,P,PA,PE,S,SG)",
        column2Rate: "90%",
      },
      {
        htsno: "6109.10.00.04",
        description: "T-shirts, all white, short hemmed sleeves, hemmed bottom",
        units: ["doz.", "kg"],
        generalRate: "16.5%",
        inheritedFrom8Digit: "6109.10.00",
      },
    ],
  };
}

export function getSampleDuty() {
  return {
    sample: true,
    source: "USITC HTS + Frankfurter ECB FX (Sample)",
    fetchedAt: "2026-12-20T00:00:00.000Z",
    query: "6109.10.00.04",
    matchedHts: {
      htsno: "6109.10.00.04",
      description: "T-shirts, all white, short hemmed sleeves, hemmed bottom",
      units: ["doz.", "kg"],
      generalRate: "16.5%",
      specialRate: "Free (AU,BH,CL,CO,IL,JO,KR,MA,OM,P,PA,PE,S,SG)",
      column2Rate: "90%",
      inheritedFrom8Digit: "6109.10.00",
    },
    breakdown: {
      originCountry: "VN",
      destinationCountry: "US",
      activeColumn: "Column 1 General (NTR/MFN)",
      appliedRate: "16.5%",
      ftaProgram: null,
      section301ReviewRequired: false,
      column2Applied: false,
      deMinimis: { thresholdUsd: 800, dutyExemptByDeMinimis: false },
      customsValueUsd: 5000,
      cifValueUsd: 5000,
      baseDutyUsd: 825,
      mpfUsd: 32.71,
      hmfUsd: 0,
      importVatRatePct: 0,
      importVatUsd: 0,
      totalCustomsAndTaxUsd: 857.71,
    },
    fx: { base: "USD", targetCurrency: "USD", rate: 1, totalCustomsAndTaxLocal: 857.71, fxLive: false },
  };
}

export function getSampleLandedCost() {
  return {
    sample: true,
    source: "USITC HTS + CBP MPF/HMF + 22-Country VAT/De Minimis (Sample)",
    fetchedAt: "2026-12-20T00:00:00.000Z",
    destinationCountry: "US",
    transportMode: "ocean",
    allocationMethod: "hybrid",
    targetMarginPct: 35,
    totals: {
      skuCount: 2,
      totalUnits: 700,
      totalFobUsd: 8500,
      freightUsd: 620,
      insuranceUsd: 65,
      totalDutiesUsd: 577.5,
      shipmentMpfUsd: 32.71,
      shipmentHmfUsd: 10.63,
      totalImportVatUsd: 0,
      grandTotalLandedUsd: 9805.84,
      effectiveDutyPlusTaxPct: 7.3,
    },
    skuAllocations: [
      {
        sku: "TEE-COT-VN",
        matchedHts: "6109.10.00.04",
        originCountry: "VN",
        appliedRate: "16.5%",
        quantity: 500,
        fobValueUsd: 3500,
        baseDutyUsd: 577.5,
        totalLandedUsd: 4378.12,
        landedCostPerUnitUsd: 8.7562,
        suggestedRetailPriceUsd: 13.47,
      },
      {
        sku: "ANC-HP-MX",
        matchedHts: "8518.30.20.00",
        originCountry: "MX",
        appliedRate: "Free",
        quantity: 200,
        fobValueUsd: 5000,
        baseDutyUsd: 0,
        totalLandedUsd: 5427.72,
        landedCostPerUnitUsd: 27.1386,
        suggestedRetailPriceUsd: 41.75,
      },
    ],
  };
}
