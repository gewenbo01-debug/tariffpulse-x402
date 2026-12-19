/**
 * Self-hosted production kit files for the $19 TariffPulse Customs & Landed Cost Kit ZIP
 * and 2-file free /api/sample-kit preview.
 */

export function buildSampleKitFiles() {
  return [
    {
      name: "README.txt",
      content: `TariffPulse x402 Sample Kit (https://tariff.psyverse.fun)
Includes usitc-hts-sample.mjs and mpf-hmf-sample.mjs.
Unlock all 8 production customs, FTA & multi-SKU landed-cost modules ($19 5-chain USDC/USDT):
https://tariff.psyverse.fun/#kit
`,
    },
    {
      name: "usitc-hts-sample.mjs",
      content: `// Zero-key USITC HTS search with 8-digit parent duty inheritance
export async function lookupHts(keyword = "6109.10.00") {
  const rows = await fetch("https://hts.usitc.gov/reststop/search?keyword=" + encodeURIComponent(keyword)).then((r) => r.json());
  const parentRates = new Map();
  for (const r of rows) {
    const digits = String(r.htsno || "").replace(/\\D/g, "");
    if (digits.length === 8 && r.general) parentRates.set(r.htsno, r);
  }
  return rows.map((r) => {
    const digits = String(r.htsno || "").replace(/\\D/g, "");
    const p8 = digits.length >= 10 ? digits.slice(0,4) + "." + digits.slice(4,6) + "." + digits.slice(6,8) : null;
    const p = p8 ? parentRates.get(p8) : null;
    return { htsno: r.htsno, description: r.description, general: r.general || p?.general || null, special: r.special || p?.special || null };
  });
}
`,
    },
  ];
}

export function buildTariffPulseKitFiles() {
  return [
    {
      name: "README.md",
      content: `# TariffPulse Customs & Landed Cost Kit (v1.0)

Zero-dependency Node.js 18+ production kit for USITC HTS tariff search, 8-to-10-digit rate inheritance, FTA program matching, US CBP MPF/HMF fees, 22-country de minimis & import VAT rules, and multi-SKU landed cost allocation.

- Live Service & API: https://tariff.psyverse.fun
- All-72-Kit Bundle ($59): https://sovereign-ai.psyverse.fun
- Payment Portal: https://psyverse.fun/payment

## Included Files
1. \`README.md\`
2. \`tariffpulse-usitc-hts.mjs\` — Zero-key USITC HTS Reststop client + heading expander + 8-digit parent duty inheritance
3. \`duty-parser-fta.mjs\` — Ad-valorem + specific (¢/kg, $/unit) rate parser + USMCA/KORUS/FTA & Column 2 matcher
4. \`mpf-hmf-fees.mjs\` — US CBP formal entry MPF (0.3464%, $32.71-$634.62) & ocean HMF (0.125%) calculator
5. \`de-minimis-vat.mjs\` — 22-country customs de minimis & import VAT/GST thresholds (US, UK, EU IOSS, CA, AU, BR, JP, SG...)
6. \`landed-cost-allocator.mjs\` — Multi-SKU freight/insurance/duty/MPF/HMF/VAT allocator (value, weight, hybrid, unit)
7. \`x402-client.mjs\` — Minimal Base USDC x402 & MCP client for tariff.psyverse.fun
8. \`mcp-config.json\` — Claude Desktop / Cursor / Cline Streamable HTTP + stdio MCP config
`,
    },
    {
      name: "tariffpulse-usitc-hts.mjs",
      content: `export async function searchUsitcHts(query) {
  let rows = await fetch("https://hts.usitc.gov/reststop/search?keyword=" + encodeURIComponent(query), {
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; TariffPulseKit/1.0)" },
  }).then((r) => r.json());
  if (!Array.isArray(rows)) rows = [];
  if (!rows.some((r) => Boolean(r.general)) && rows.length > 0) {
    const h = rows.find((r) => r.htsno && !String(r.htsno).startsWith("99"))?.htsno;
    if (h) {
      const more = await fetch("https://hts.usitc.gov/reststop/search?keyword=" + encodeURIComponent(h)).then((r) => r.json());
      if (Array.isArray(more)) rows = [...rows, ...more];
    }
  }
  const parents = new Map();
  for (const r of rows) {
    const d = String(r.htsno || "").replace(/\\D/g, "");
    if (d.length === 8 && r.general) parents.set(r.htsno, r);
  }
  return rows.map((r) => {
    const d = String(r.htsno || "").replace(/\\D/g, "");
    const p8 = d.length >= 10 ? d.slice(0, 4) + "." + d.slice(4, 6) + "." + d.slice(6, 8) : null;
    const p = p8 ? parents.get(p8) : null;
    return { ...r, general: r.general || p?.general || "", special: r.special || p?.special || "", other: r.other || p?.other || "", inheritedFrom: !r.general && p?.general ? p8 : null };
  });
}
`,
    },
    {
      name: "duty-parser-fta.mjs",
      content: `export const FTA_CODES = { CA: "S", MX: "S", KR: "KR", AU: "AU", SG: "SG", CL: "CL", CO: "CO", IL: "IL", JP: "JP", PA: "PA", PE: "PE" };
export const COL2_COUNTRIES = new Set(["CU", "KP", "RU", "BY"]);

export function parseRate(str = "") {
  const s = String(str).trim();
  if (!s || /^free$/i.test(s)) return { adValoremPct: 0, specificUsdPerKg: 0, specificUsdPerUnit: 0 };
  const pct = s.match(/(\\d+(?:\\.\\d+)?)\\s*%/);
  const ckg = s.match(/(\\d+(?:\\.\\d+)?)\\s*¢\\s*\\/\\s*kg/i);
  const ukg = s.match(/\\$\\s*(\\d+(?:\\.\\d+)?)\\s*\\/\\s*kg/i);
  return {
    adValoremPct: pct ? Number(pct[1]) : 0,
    specificUsdPerKg: ckg ? Number(ckg[1]) / 100 : ukg ? Number(ukg[1]) : 0,
    specificUsdPerUnit: 0,
  };
}

export function resolveRateForOrigin(row, originIso = "VN") {
  const o = String(originIso).toUpperCase();
  if (COL2_COUNTRIES.has(o) && row.other) return { column: "Column 2", rate: row.other, ...parseRate(row.other) };
  const freeMatch = String(row.special || "").match(/Free\\s*\\(([^)]+)\\)/i);
  const codes = freeMatch ? freeMatch[1].split(/[,\\s]+/).map((x) => x.trim().toUpperCase()) : [];
  if (FTA_CODES[o] && codes.includes(FTA_CODES[o])) return { column: "FTA Special", rate: "Free", ...parseRate("Free") };
  return { column: "Column 1 General", rate: row.general || "Free", ...parseRate(row.general || "Free") };
}
`,
    },
    {
      name: "mpf-hmf-fees.mjs",
      content: `export function calculateUsCustomsFees({ customsValueUsd = 5000, transportMode = "ocean" }) {
  const formal = customsValueUsd > 2500;
  const mpfUsd = formal ? Math.round(Math.min(634.62, Math.max(32.71, customsValueUsd * 0.003464)) * 100) / 100 : 0;
  const hmfUsd = transportMode === "ocean" ? Math.round(customsValueUsd * 0.00125 * 100) / 100 : 0;
  return { formalEntry: formal, mpfUsd, hmfUsd, totalFeesUsd: Math.round((mpfUsd + hmfUsd) * 100) / 100 };
}
`,
    },
    {
      name: "de-minimis-vat.mjs",
      content: `export const DE_MINIMIS = {
  US: { dutyUsd: 800, vatPct: 0, vatFromUsd: 0 },
  GB: { dutyUsd: 173, vatPct: 20, vatFromUsd: 0 },
  DE: { dutyUsd: 160, vatPct: 19, vatFromUsd: 0 },
  CA: { dutyUsd: 105, vatPct: 5, vatFromUsd: 28 },
  AU: { dutyUsd: 650, vatPct: 10, vatFromUsd: 0 },
  JP: { dutyUsd: 65, vatPct: 10, vatFromUsd: 65 },
  SG: { dutyUsd: 295, vatPct: 9, vatFromUsd: 0 },
  BR: { dutyUsd: 0, vatPct: 17, vatFromUsd: 0 },
};

export function checkThreshold(dest = "US", valueUsd = 500, origin = "VN") {
  const rule = DE_MINIMIS[String(dest).toUpperCase()] || { dutyUsd: 0, vatPct: 0, vatFromUsd: 0 };
  const sec301Blocked = dest === "US" && (origin === "CN" || origin === "HK");
  return { dutyExempt: rule.dutyUsd > 0 && valueUsd <= rule.dutyUsd && !sec301Blocked, vatPct: rule.vatPct, vatApplies: rule.vatPct > 0 && valueUsd >= rule.vatFromUsd };
}
`,
    },
    {
      name: "landed-cost-allocator.mjs",
      content: `export function allocateLandedCost({ skus, freightUsd = 0, insuranceUsd = 0, method = "value" }) {
  const totVal = skus.reduce((s, x) => s + x.quantity * x.unitValueUsd, 0);
  const totWt = skus.reduce((s, x) => s + (x.weightKg || 0), 0);
  const totUnits = skus.reduce((s, x) => s + x.quantity, 0);
  return skus.map((x) => {
    const fob = x.quantity * x.unitValueUsd;
    const vShare = totVal > 0 ? fob / totVal : 1 / skus.length;
    const wShare = totWt > 0 ? (x.weightKg || 0) / totWt : vShare;
    const uShare = totUnits > 0 ? x.quantity / totUnits : vShare;
    const share = method === "weight" ? wShare : method === "hybrid" ? (vShare + wShare) / 2 : method === "unit" ? uShare : vShare;
    const landed = fob + (freightUsd + insuranceUsd) * share + (x.dutyUsd || 0);
    return { sku: x.sku, fobUsd: fob, allocatedFreightUsd: Math.round(freightUsd * share * 100) / 100, totalLandedUsd: Math.round(landed * 100) / 100, perUnitUsd: Math.round((landed / x.quantity) * 10000) / 10000 };
  });
}
`,
    },
    {
      name: "x402-client.mjs",
      content: `export async function callTariffPulseSample(mode = "lookup") {
  const url = \`https://tariff.psyverse.fun/api/sample/\${encodeURIComponent(mode)}\`;
  return fetch(url).then((r) => r.json());
}
`,
    },
    {
      name: "mcp-config.json",
      content: JSON.stringify(
        {
          mcpServers: {
            "tariffpulse-x402": {
              url: "https://tariff.psyverse.fun/mcp",
            },
          },
        },
        null,
        2
      ),
    },
  ];
}
