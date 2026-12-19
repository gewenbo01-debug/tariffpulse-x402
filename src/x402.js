/**
 * x402 Payment Required (v2 + v1) verification and settlement via PayAI Facilitator on Base Mainnet.
 */

import {
  BASE_USDC_ADDRESS,
  DEFAULT_HTS_QUERY,
  FACILITATOR_URL,
  PAYMENT_PORTAL,
  PAY_TO_ADDRESS,
} from "./config.js";
import { getSampleLookup } from "./tariffEngine.js";

export function buildPaymentRequirements({ amountAtomic, resourceUrl, description }) {
  return {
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
  };
}

export function buildPaymentRequiredBody({
  amountAtomic,
  resourceUrl,
  description,
  bazaarMeta = null,
}) {
  const requirements = buildPaymentRequirements({ amountAtomic, resourceUrl, description });
  const priceUsd = (Number(amountAtomic) / 1e6).toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  const method = bazaarMeta?.method || "GET";
  const queryParams = bazaarMeta?.queryParams || { query: DEFAULT_HTS_QUERY };
  const bodyParams = bazaarMeta?.bodyParams || { query: DEFAULT_HTS_QUERY };
  const requiredParams = bazaarMeta?.requiredParams || [];
  const outputExample = bazaarMeta?.outputExample || getSampleLookup();

  const inputSchemaProps =
    method === "GET"
      ? {
          queryParams: {
            type: "object",
            properties: Object.fromEntries(Object.keys(queryParams).map((k) => [k, { type: "string" }])),
            required: requiredParams,
          },
        }
      : {
          body: {
            type: "object",
            properties: Object.fromEntries(
              Object.entries(bodyParams).map(([k, v]) => [k, { type: Array.isArray(v) ? "array" : typeof v === "number" ? "number" : "string" }])
            ),
            required: requiredParams,
          },
        };

  return {
    x402Version: 2,
    error: "Payment Required",
    message: `This endpoint requires $${priceUsd} USDC on Base (eip155:8453) via x402.`,
    resource: {
      url: resourceUrl,
      description,
      mimeType: "application/json",
    },
    accepts: [requirements],
    extensions: {
      bazaar: {
        name: bazaarMeta?.name || "TariffPulse x402",
        discoverable: true,
        category: "finance",
        tags: ["tariff", "hts", "usitc", "customs-duty", "landed-cost", "de-minimis", "x402"],
        info: {
          input: {
            type: "http",
            method,
            ...(method === "GET" ? { queryParams } : { bodyParams }),
            headers: {
              "PAYMENT-SIGNATURE": "x402 EIP-3009 USDC payment signature (Base mainnet)",
            },
          },
          output: {
            type: "json",
            example: outputExample,
          },
        },
        schema: {
          $schema: "https://json-schema.org/draft/2020-12/schema",
          type: "object",
          properties: {
            input: {
              type: "object",
              properties: {
                method: { type: "string", const: method },
                ...inputSchemaProps,
              },
              required: ["method", method === "GET" ? "queryParams" : "body"],
            },
            output: {
              type: "object",
              properties: {
                type: { type: "string", const: "json" },
                example: { type: "object" },
              },
              required: ["type"],
            },
          },
          required: ["input", "output"],
        },
      },
    },
    human_fallback: {
      payment_portal: PAYMENT_PORTAL,
      ens: "gewenbo.eth",
      wallet: PAY_TO_ADDRESS,
    },
  };
}

export function encodeBase64Json(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

export function buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }) {
  return encodeBase64Json({
    x402Version: 2,
    accepts: [buildPaymentRequirements({ amountAtomic, resourceUrl, description })],
  });
}

export function extractPaymentHeader(headers) {
  const sig = headers["payment-signature"] || headers["x-payment"];
  if (!sig) return null;
  const raw = String(sig).trim();
  if (!raw) return null;
  try {
    return JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
}

export async function verifyAndSettleX402({ paymentPayload, amountAtomic, resourceUrl, description }) {
  const reqs = buildPaymentRequirements({ amountAtomic, resourceUrl, description });
  const payloadVersion = Number(paymentPayload?.x402Version || 2);
  const body = {
    x402Version: payloadVersion,
    paymentPayload: {
      ...paymentPayload,
      x402Version: payloadVersion,
      accepted: paymentPayload?.accepted || reqs,
    },
    paymentRequirements: reqs,
  };

  const verifyRes = await fetch(`${FACILITATOR_URL}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const verifyJson = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !verifyJson.isValid) {
    return {
      ok: false,
      reason: verifyJson.invalidReason || verifyJson.error || `Facilitator verify HTTP ${verifyRes.status}`,
    };
  }

  const settleRes = await fetch(`${FACILITATOR_URL}/settle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const settleJson = await settleRes.json().catch(() => ({}));
  if (!settleRes.ok || !settleJson.success) {
    return {
      ok: false,
      reason: settleJson.errorReason || settleJson.error || `Facilitator settle HTTP ${settleRes.status}`,
    };
  }

  return {
    ok: true,
    payer: verifyJson.payer || settleJson.payer || null,
    settlement: settleJson,
  };
}
