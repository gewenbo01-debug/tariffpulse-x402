/**
 * Discovery descriptors for TariffPulse x402:
 * /.well-known/x402.json, /.well-known/mcp.json, /openapi.json, /llms.txt
 */

import {
  BASE_USDC_ADDRESS,
  CANONICAL_URL,
  DEFAULT_DESTINATION,
  DEFAULT_HTS_QUERY,
  DEFAULT_ORIGIN,
  GITHUB_REPO_URL,
  HUB_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
  PRICING,
  SAMPLE_QUERIES,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import { getSampleDuty, getSampleLandedCost, getSampleLookup } from "./tariffEngine.js";

function buildAccept(amountAtomic, description, resourceUrl) {
  return [
    {
      scheme: "exact",
      network: "eip155:8453",
      amount: String(amountAtomic),
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      maxTimeoutSeconds: 120,
      extra: {
        name: "USD Coin",
        version: "2",
        resource: resourceUrl,
        description,
      },
    },
  ];
}

export function buildX402Catalog(baseUrl = CANONICAL_URL) {
  const endpoints = [
    {
      method: "GET",
      url: `${baseUrl}/api/tariff/lookup`,
      pricing: "$0.002 USDC (Base)",
      description:
        "Zero-key USITC HTS search with 8-to-10-digit parent duty inheritance, FTA codes & Column 2 rates ($0.002 Base USDC)",
      accepts: buildAccept(
        PRICING.lookupAtomic,
        "USITC HTS lookup with 8-digit rate inheritance & FTA codes ($0.002 Base USDC)",
        `${baseUrl}/api/tariff/lookup`
      ),
    },
    {
      method: "GET",
      url: `${baseUrl}/api/tariff/duty`,
      pricing: "$0.003 USDC (Base)",
      description:
        "Origin-aware customs duty, US MPF/HMF, 22-country de minimis & import VAT + live ECB FX calculation ($0.003 Base USDC)",
      accepts: buildAccept(
        PRICING.dutyAtomic,
        "Origin-aware USITC duty, MPF/HMF, de minimis & import VAT calculator ($0.003 Base USDC)",
        `${baseUrl}/api/tariff/duty`
      ),
    },
    {
      method: "POST",
      url: `${baseUrl}/api/tariff/landed-cost`,
      pricing: "$0.005 USDC (Base)",
      description:
        "Multi-SKU landed cost allocation (freight, insurance, USITC duties, MPF/HMF & destination VAT) across 1-25 SKUs ($0.005 Base USDC)",
      accepts: buildAccept(
        PRICING.landedAtomic,
        "Multi-SKU customs duty & landed cost allocation engine ($0.005 Base USDC)",
        `${baseUrl}/api/tariff/landed-cost`
      ),
    },
  ];

  return {
    version: "x402/2",
    x402Version: 2,
    service: `${SERVICE_NAME} — USITC HTS Lookup, FTA Duty & Multi-SKU Landed Cost Engine`,
    payTo: PAY_TO_ADDRESS,
    network: "eip155:8453",
    sampleUrl: `${baseUrl}/api/sample/lookup`,
    resources: [
      `${baseUrl}/api/tariff/lookup`,
      `${baseUrl}/api/tariff/duty`,
      `${baseUrl}/api/tariff/landed-cost`,
    ],
    accepts: endpoints[0].accepts,
    endpoints,
    discovery: {
      mcp: `${baseUrl}/mcp`,
      mcpManifest: `${baseUrl}/.well-known/mcp.json`,
      openapi: `${baseUrl}/openapi.json`,
      llms: `${baseUrl}/llms.txt`,
    },
    hub: HUB_URL,
  };
}

export function buildMcpManifest(baseUrl = CANONICAL_URL) {
  return {
    name: SERVICE_ID,
    displayName: SERVICE_NAME,
    version: SERVICE_VERSION,
    description:
      "Zero-API-key USITC HTS tariff schedule lookup, FTA & MPF/HMF duty calculator, 22-country de minimis & multi-SKU landed cost API.",
    url: baseUrl,
    remotes: [{ type: "streamable-http", url: `${baseUrl}/mcp` }],
    x402: {
      network: "eip155:8453",
      asset: BASE_USDC_ADDRESS,
      payTo: PAY_TO_ADDRESS,
      endpoints: [
        { path: "/api/tariff/lookup", method: "GET", priceUsd: "0.002", amountAtomic: PRICING.lookupAtomic },
        { path: "/api/tariff/duty", method: "GET", priceUsd: "0.003", amountAtomic: PRICING.dutyAtomic },
        { path: "/api/tariff/landed-cost", method: "POST", priceUsd: "0.005", amountAtomic: PRICING.landedAtomic },
      ],
    },
    repository: GITHUB_REPO_URL,
  };
}

export function buildOpenApiSpec(baseUrl = CANONICAL_URL) {
  const sampleLookup = getSampleLookup();
  const sampleDuty = getSampleDuty();
  const sampleLanded = getSampleLandedCost();
  return {
    openapi: "3.1.0",
    info: {
      title: SERVICE_NAME,
      version: SERVICE_VERSION,
      description:
        "Zero-API-key USITC Harmonized Tariff Schedule lookup, FTA/Section 301 duty & MPF/HMF engine, and multi-SKU landed cost allocator.",
      contact: {
        name: "Psyverse",
        url: PAYMENT_PORTAL,
      },
      "x-guidance":
        `1. Test FREE /api/health, /api/sample/lookup, /api/sample/duty, /api/sample/landed-cost, or /mcp first. 2. Paid x402 routes require EIP-3009 USDC on Base (eip155:8453) to ${PAY_TO_ADDRESS} via PAYMENT-SIGNATURE ($0.002-$0.005). 3. Unlock the $19 TariffPulse Customs Kit ZIP via POST /api/verify-tx.`,
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health and endpoint pricing",
          security: [],
          responses: { "200": { description: "Healthy service status JSON" } },
        },
      },
      "/api/sample/lookup": {
        get: {
          operationId: "getSampleLookup",
          summary: "Deterministic offline USITC HTS lookup sample",
          security: [],
          responses: { "200": { description: "Sample HTS JSON", content: { "application/json": { example: sampleLookup } } } },
        },
      },
      "/api/sample/duty": {
        get: {
          operationId: "getSampleDuty",
          summary: "Deterministic offline import duty + MPF/HMF sample",
          security: [],
          responses: { "200": { description: "Sample duty JSON", content: { "application/json": { example: sampleDuty } } } },
        },
      },
      "/api/sample/landed-cost": {
        get: {
          operationId: "getSampleLandedCost",
          summary: "Deterministic offline multi-SKU landed cost allocation sample",
          security: [],
          responses: { "200": { description: "Sample landed cost JSON", content: { "application/json": { example: sampleLanded } } } },
        },
      },
      "/api/tariff/lookup": {
        get: {
          operationId: "lookupUsitcHts",
          summary: "Live USITC HTS search with 8-to-10-digit inheritance ($0.002 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.002", currency: "USD" },
          },
          parameters: [
            { name: "query", in: "query", required: false, schema: { type: "string", default: DEFAULT_HTS_QUERY } },
            { name: "limit", in: "query", required: false, schema: { type: "integer", default: 10 } },
          ],
          responses: {
            "200": { description: "USITC HTS tariff schedule JSON", content: { "application/json": { example: sampleLookup } } },
            "402": { description: "x402 Payment Required ($0.002 USDC Base)" },
          },
        },
      },
      "/api/tariff/duty": {
        get: {
          operationId: "calculateImportDuty",
          summary: "Live origin-aware duty, MPF/HMF, de minimis & VAT calculation ($0.003 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.003", currency: "USD" },
          },
          parameters: [
            { name: "query", in: "query", required: false, schema: { type: "string", default: "6109.10.00.04" } },
            { name: "originCountry", in: "query", required: false, schema: { type: "string", default: DEFAULT_ORIGIN } },
            { name: "destinationCountry", in: "query", required: false, schema: { type: "string", default: DEFAULT_DESTINATION } },
            { name: "customsValueUsd", in: "query", required: false, schema: { type: "number", default: 5000 } },
          ],
          responses: {
            "200": { description: "Customs duty & VAT breakdown JSON", content: { "application/json": { example: sampleDuty } } },
            "402": { description: "x402 Payment Required ($0.003 USDC Base)" },
          },
        },
      },
      "/api/tariff/landed-cost": {
        post: {
          operationId: "allocateLandedCost",
          summary: "Multi-SKU freight, duty, MPF/HMF & VAT landed cost allocation ($0.005 Base USDC)",
          "x-payment-info": {
            protocols: [{ x402: { network: "eip155:8453", asset: "USDC" } }],
            price: { mode: "fixed", amount: "0.005", currency: "USD" },
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    destinationCountry: { type: "string", default: "US" },
                    transportMode: { type: "string", default: "ocean" },
                    allocationMethod: { type: "string", default: "hybrid" },
                    freightUsd: { type: "number", default: 620 },
                    insuranceUsd: { type: "number", default: 65 },
                    skus: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Per-SKU landed cost allocation JSON", content: { "application/json": { example: sampleLanded } } },
            "402": { description: "x402 Payment Required ($0.005 USDC Base)" },
          },
        },
      },
      "/mcp": {
        post: {
          operationId: "callMcp",
          summary: "Streamable HTTP MCP endpoint",
          security: [],
          responses: { "200": { description: "JSON-RPC 2.0 MCP response" } },
        },
      },
    },
  };
}

export function buildLlmsTxt(baseUrl = CANONICAL_URL) {
  return `# ${SERVICE_NAME}
> Zero-API-key USITC Harmonized Tariff Schedule (HTS) lookup, FTA & MPF/HMF duty calculator, 22-country de minimis & import VAT, and multi-SKU landed cost allocation via x402 Base USDC & MCP.

## Base URL
${baseUrl}

## Free Endpoints
- GET ${baseUrl}/api/health
- GET ${baseUrl}/api/sample/lookup
- GET ${baseUrl}/api/sample/duty
- GET ${baseUrl}/api/sample/landed-cost
- GET ${baseUrl}/api/sample-kit
- POST ${baseUrl}/mcp (Streamable HTTP MCP, 6 read-only tools)

## Paid x402 Endpoints (Base USDC eip155:8453 -> ${PAY_TO_ADDRESS})
- GET/POST ${baseUrl}/api/tariff/lookup ($0.002 USDC) — USITC HTS search + 8-digit rate inheritance
- GET/POST ${baseUrl}/api/tariff/duty ($0.003 USDC) — Origin-aware duty, MPF/HMF, de minimis & VAT + ECB FX
- POST ${baseUrl}/api/tariff/landed-cost ($0.005 USDC) — Multi-SKU shipment landed cost allocation

## Self-Hosted Customs Kit ($19 USDC/USDT on Base/Arbitrum/Optimism/Polygon/Ethereum or PayPal)
- POST ${baseUrl}/api/verify-tx {"chain":"base","txHash":"0x..."}
- Bundle Hub ($59 for 72 kits): ${HUB_URL}
- Samples: ${SAMPLE_QUERIES.map((s) => s.query).join(", ")}
`;
}
