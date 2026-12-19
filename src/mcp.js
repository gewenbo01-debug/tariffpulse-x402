/**
 * Streamable HTTP & stdio MCP Server for TariffPulse x402.
 */

import {
  CANONICAL_URL,
  PRICING,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
} from "./config.js";
import {
  getSampleDuty,
  getSampleLandedCost,
  getSampleLookup,
  runDutyCalculation,
  runHtsLookup,
  runLandedCostAllocation,
  validateDutyParams,
  validateLandedCostParams,
  validateLookupParams,
} from "./tariffEngine.js";
import { buildPaymentRequiredBody, extractPaymentHeader, verifyAndSettleX402 } from "./x402.js";

const TOOL_LIST = [
  {
    name: "lookup_usitc_hts",
    description:
      "Search live USITC Harmonized Tariff Schedule codes or product keywords with 8-to-10-digit duty rate inheritance, FTA special codes & Column 2 rates (or pass sample=true).",
    annotations: {
      title: "USITC HTS Tariff Lookup",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", minLength: 2, maxLength: 80, description: "HTS code or product keyword e.g. 6109.10.00 or lithium" },
        limit: { type: "integer", minimum: 1, maximum: 25, description: "Max tariff rows to return (default 10)" },
        sample: { type: "boolean", description: "Return calibrated offline sample without network calls" },
      },
      required: ["query"],
    },
  },
  {
    name: "calculate_import_duty",
    description:
      "Compute origin-aware USITC import duty, FTA preferential elimination, US MPF/HMF, 22-country de minimis & VAT, and live Frankfurter ECB FX conversion (or pass sample=true).",
    annotations: {
      title: "Customs Duty & VAT Calculator",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", minLength: 2, maxLength: 80, description: "HTS code or keyword e.g. 6109.10.00.04" },
        originCountry: { type: "string", minLength: 2, maxLength: 2, description: "2-letter ISO origin country e.g. VN, MX, CN, KR" },
        destinationCountry: { type: "string", minLength: 2, maxLength: 2, description: "2-letter ISO destination country e.g. US, GB, DE, CA" },
        customsValueUsd: { type: "number", minimum: 0.01, maximum: 50000000, description: "Declared customs FOB value in USD" },
        quantity: { type: "number", minimum: 1, maximum: 10000000, description: "Unit quantity" },
        weightKg: { type: "number", minimum: 0, maximum: 10000000, description: "Gross weight in kg" },
        transportMode: { type: "string", enum: ["ocean", "air", "express"], description: "Freight mode" },
        sample: { type: "boolean", description: "Return calibrated offline sample without network calls" },
      },
      required: ["query"],
    },
  },
  {
    name: "allocate_landed_cost",
    description:
      "Allocate ocean/air freight, insurance, USITC duties, MPF/HMF & destination import VAT across 1-25 SKUs with per-unit landed cost & margin pricing (or pass sample=true).",
    annotations: {
      title: "Multi-SKU Landed Cost Allocator",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        destinationCountry: { type: "string", minLength: 2, maxLength: 2, description: "Destination 2-letter ISO code (default US)" },
        transportMode: { type: "string", enum: ["ocean", "air", "express"], description: "Freight mode (default ocean)" },
        allocationMethod: { type: "string", enum: ["value", "weight", "hybrid", "unit"], description: "Freight allocation method" },
        freightUsd: { type: "number", minimum: 0, maximum: 5000000, description: "Total freight in USD" },
        insuranceUsd: { type: "number", minimum: 0, maximum: 5000000, description: "Total insurance in USD" },
        targetMarginPct: { type: "number", minimum: 0, maximum: 90, description: "Target gross margin % for retail pricing" },
        skus: {
          type: "array",
          minItems: 1,
          maxItems: 25,
          description: "Array of 1-25 SKU objects",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              sku: { type: "string", minLength: 1, maxLength: 40 },
              hts: { type: "string", minLength: 2, maxLength: 80 },
              description: { type: "string", minLength: 2, maxLength: 120 },
              originCountry: { type: "string", minLength: 2, maxLength: 2 },
              quantity: { type: "number", minimum: 1, maximum: 10000000 },
              unitValueUsd: { type: "number", minimum: 0.01, maximum: 1000000 },
              weightKg: { type: "number", minimum: 0, maximum: 10000000 },
            },
            required: ["quantity", "unitValueUsd"],
          },
        },
        sample: { type: "boolean", description: "Return calibrated offline sample without network calls" },
      },
    },
  },
  {
    name: "get_tariffpulse_health",
    description: "Check TariffPulse x402 service health, upstream USITC/Frankfurter status & x402 pricing.",
    annotations: {
      title: "TariffPulse Service Health",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "preview_tariff_sample",
    description: "Return deterministic offline samples for USITC HTS lookup, import duty calculation, or multi-SKU landed cost allocation.",
    annotations: {
      title: "TariffPulse Sample Preview",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: { type: "string", enum: ["lookup", "duty", "landed-cost"], description: "Sample dataset to return" },
      },
    },
  },
  {
    name: "get_tariffpulse_pricing",
    description: "Return Base USDC x402 per-call pricing and $19 5-chain self-hosted TariffPulse Customs Kit details.",
    annotations: {
      title: "TariffPulse Pricing & Kit Info",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
];

export const MCP_TOOLS = TOOL_LIST;

function jsonContent(obj) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] };
}

export async function handleMcpRequest(rpc, { baseUrl = CANONICAL_URL, headers = {} } = {}) {
  if (!rpc || typeof rpc !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" } };
  }
  const { id, method, params } = rpc;
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: SERVICE_ID, version: SERVICE_VERSION },
      },
    };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOL_LIST } };
  }
  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};
    try {
      if (toolName === "get_tariffpulse_health") {
        return {
          jsonrpc: "2.0",
          id,
          result: jsonContent({
            ok: true,
            service: SERVICE_ID,
            name: SERVICE_NAME,
            version: SERVICE_VERSION,
            canonicalUrl: CANONICAL_URL,
            upstreams: ["https://hts.usitc.gov/reststop/search", "https://api.frankfurter.dev/v1/latest"],
          }),
        };
      }
      if (toolName === "preview_tariff_sample") {
        const mode = String(args.mode || "lookup");
        const data = mode === "duty" ? getSampleDuty() : mode === "landed-cost" ? getSampleLandedCost() : getSampleLookup();
        return { jsonrpc: "2.0", id, result: jsonContent(data) };
      }
      if (toolName === "get_tariffpulse_pricing") {
        return {
          jsonrpc: "2.0",
          id,
          result: jsonContent({
            service: SERVICE_NAME,
            network: "eip155:8453",
            endpoints: [
              { path: "/api/tariff/lookup", usd: 0.002 },
              { path: "/api/tariff/duty", usd: 0.003 },
              { path: "/api/tariff/landed-cost", usd: 0.005 },
            ],
            selfHostedKitUsd: PRICING.kitUsd,
            url: `${baseUrl}/#kit`,
          }),
        };
      }

      const paymentPayload = extractPaymentHeader(headers);

      if (toolName === "lookup_usitc_hts") {
        if (args.sample === true) return { jsonrpc: "2.0", id, result: jsonContent(getSampleLookup()) };
        const chk = validateLookupParams(args);
        if (!chk.ok) return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: chk.error }) } };
        if (paymentPayload) {
          const settled = await verifyAndSettleX402({
            paymentPayload,
            amountAtomic: PRICING.lookupAtomic,
            resourceUrl: `${baseUrl}/api/tariff/lookup`,
            description: "USITC HTS lookup ($0.002 Base USDC)",
          });
          if (!settled.ok) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                ...jsonContent(
                  buildPaymentRequiredBody({
                    amountAtomic: PRICING.lookupAtomic,
                    resourceUrl: `${baseUrl}/api/tariff/lookup`,
                    description: "USITC HTS lookup ($0.002 Base USDC)",
                  })
                ),
              },
            };
          }
        }
        return { jsonrpc: "2.0", id, result: jsonContent(await runHtsLookup(args)) };
      }

      if (toolName === "calculate_import_duty") {
        if (args.sample === true) return { jsonrpc: "2.0", id, result: jsonContent(getSampleDuty()) };
        const chk = validateDutyParams(args);
        if (!chk.ok) return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: chk.error }) } };
        if (paymentPayload) {
          const settled = await verifyAndSettleX402({
            paymentPayload,
            amountAtomic: PRICING.dutyAtomic,
            resourceUrl: `${baseUrl}/api/tariff/duty`,
            description: "Customs duty & VAT calculation ($0.003 Base USDC)",
          });
          if (!settled.ok) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                ...jsonContent(
                  buildPaymentRequiredBody({
                    amountAtomic: PRICING.dutyAtomic,
                    resourceUrl: `${baseUrl}/api/tariff/duty`,
                    description: "Customs duty & VAT calculation ($0.003 Base USDC)",
                  })
                ),
              },
            };
          }
        }
        return { jsonrpc: "2.0", id, result: jsonContent(await runDutyCalculation(args)) };
      }

      if (toolName === "allocate_landed_cost") {
        if (args.sample === true || !Array.isArray(args.skus)) {
          return { jsonrpc: "2.0", id, result: jsonContent(getSampleLandedCost()) };
        }
        const chk = validateLandedCostParams(args);
        if (!chk.ok) return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: chk.error }) } };
        if (paymentPayload) {
          const settled = await verifyAndSettleX402({
            paymentPayload,
            amountAtomic: PRICING.landedAtomic,
            resourceUrl: `${baseUrl}/api/tariff/landed-cost`,
            description: "Multi-SKU landed cost allocation ($0.005 Base USDC)",
          });
          if (!settled.ok) {
            return {
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                ...jsonContent(
                  buildPaymentRequiredBody({
                    amountAtomic: PRICING.landedAtomic,
                    resourceUrl: `${baseUrl}/api/tariff/landed-cost`,
                    description: "Multi-SKU landed cost allocation ($0.005 Base USDC)",
                  })
                ),
              },
            };
          }
        }
        return { jsonrpc: "2.0", id, result: jsonContent(await runLandedCostAllocation(args)) };
      }

      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
    } catch (err) {
      return { jsonrpc: "2.0", id, result: { isError: true, ...jsonContent({ error: err?.message || "Tool execution failed" }) } };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}
