/**
 * Shared HTTP router for Aliyun FC Gateway, Vercel Serverless (api/index.js), and local Node server (server.js).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_URL,
  DEFAULT_DESTINATION,
  DEFAULT_HTS_QUERY,
  DEFAULT_ORIGIN,
  PAY_TO_ADDRESS,
  PRICING,
  SERVICE_ID,
  SERVICE_NAME,
  SERVICE_VERSION,
  TARIFF_GUIDES,
} from "./config.js";
import { buildLlmsTxt, buildMcpManifest, buildOpenApiSpec, buildX402Catalog } from "./discovery.js";
import { MCP_TOOLS, handleMcpRequest } from "./mcp.js";
import { renderBadgeSvg, renderGuidePage, renderHomePage, renderReportPage } from "./pages.js";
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
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  getKitManifest,
  verifyKitToken,
  verifyOnChainStablecoinOrder,
} from "./txVerifier.js";
import {
  buildCompactPaymentHeader,
  buildPaymentRequiredBody,
  encodeBase64Json,
  extractPaymentHeader,
  verifyAndSettleX402,
} from "./x402.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT, Authorization",
    "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
    ...extra,
  };
}

function sendRaw(req, res, statusCode, body, headers = {}) {
  res.writeHead(statusCode, corsHeaders(headers));
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(body);
}

function sendJson(req, res, statusCode, data, extraHeaders = {}) {
  sendRaw(req, res, statusCode, JSON.stringify(data, null, 2), {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
}

function sendHtml(req, res, statusCode, html) {
  sendRaw(req, res, statusCode, html, {
    "Content-Type": "text/html; charset=utf-8",
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function getBaseUrl(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (host.includes("tariff.psyverse.fun")) return CANONICAL_URL;
  if (!host) return CANONICAL_URL;
  const proto =
    req.headers["x-forwarded-proto"] ||
    (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function handlePaidX402Route({
  req,
  res,
  baseUrl,
  amountAtomic,
  description,
  bazaarMeta,
  validateInput,
  runner,
}) {
  const resourceUrl = `${baseUrl}${new URL(req.url, baseUrl).pathname}`;
  const paymentPayload = extractPaymentHeader(req.headers);

  if (!paymentPayload) {
    const body = buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta });
    const encoded = encodeBase64Json(body);
    return sendJson(req, res, 402, body, {
      "PAYMENT-REQUIRED":
        encoded.length <= 8192 ? encoded : buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }),
    });
  }

  const inputError = validateInput ? validateInput() : null;
  if (inputError) {
    return sendJson(req, res, 400, { error: inputError });
  }

  let settled;
  try {
    settled = await verifyAndSettleX402({
      paymentPayload,
      amountAtomic,
      resourceUrl,
      description,
    });
  } catch (err) {
    return sendJson(req, res, 400, { error: err?.message || "Invalid request parameters" });
  }

  if (!settled.ok) {
    const body = {
      ...buildPaymentRequiredBody({ amountAtomic, resourceUrl, description, bazaarMeta }),
      verificationFailedReason: settled.reason,
    };
    const encoded = encodeBase64Json(body);
    return sendJson(req, res, 402, body, {
      "PAYMENT-REQUIRED":
        encoded.length <= 8192 ? encoded : buildCompactPaymentHeader({ amountAtomic, resourceUrl, description }),
    });
  }

  const result = await runner();
  const receiptHeader = encodeBase64Json({
    success: true,
    payer: settled.payer,
    settlement: settled.settlement,
  });
  return sendJson(req, res, 200, { ...result, paymentSettled: true, payer: settled.payer }, {
    "PAYMENT-RESPONSE": receiptHeader,
    "X-PAYMENT-RESPONSE": receiptHeader,
  });
}

function servePublicAsset(req, res, filename, contentType) {
  const filePath = path.join(PUBLIC_DIR, filename);
  if (!fs.existsSync(filePath)) return false;
  const buf = fs.readFileSync(filePath);
  sendRaw(req, res, 200, buf, {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=3600",
  });
  return true;
}

export async function routeRequest(req, res) {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }

    const baseUrl = getBaseUrl(req);
    const parsedUrl = new URL(req.url || "/", baseUrl);
    const pathname = parsedUrl.pathname;

    if (pathname === "/" && (req.method === "GET" || req.method === "HEAD")) {
      return sendHtml(req, res, 200, renderHomePage(baseUrl));
    }

    if (pathname === "/icon.svg" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "icon.svg", "image/svg+xml")) return;
    }
    if (pathname === "/og.png" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "og.png", "image/png")) return;
    }
    if (pathname === "/logo-400.png" && (req.method === "GET" || req.method === "HEAD")) {
      if (servePublicAsset(req, res, "logo-400.png", "image/png")) return;
    }

    if (pathname === "/robots.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(
        req,
        res,
        200,
        `User-agent: *\nAllow: /\nSitemap: ${CANONICAL_URL}/sitemap.xml\n`,
        { "Content-Type": "text/plain; charset=utf-8" }
      );
    }

    if (pathname === "/sitemap.xml" && (req.method === "GET" || req.method === "HEAD")) {
      const urls = [
        `${CANONICAL_URL}/`,
        `${CANONICAL_URL}/report`,
        ...TARIFF_GUIDES.map((g) => `${CANONICAL_URL}/guides/${g.slug}`),
      ];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${u}</loc></url>`)
        .join("\n")}\n</urlset>\n`;
      return sendRaw(req, res, 200, xml, { "Content-Type": "application/xml; charset=utf-8" });
    }

    if (pathname === "/llms.txt" && (req.method === "GET" || req.method === "HEAD")) {
      return sendRaw(req, res, 200, buildLlmsTxt(baseUrl), { "Content-Type": "text/plain; charset=utf-8" });
    }

    if (
      (pathname === "/.well-known/x402.json" || pathname === "/.well-known/x402") &&
      (req.method === "GET" || req.method === "HEAD")
    ) {
      return sendJson(req, res, 200, buildX402Catalog(baseUrl));
    }

    if (pathname === "/.well-known/mcp.json" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildMcpManifest(baseUrl));
    }

    if (pathname === "/openapi.json" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, buildOpenApiSpec(baseUrl));
    }

    if (pathname.startsWith("/guides/") && (req.method === "GET" || req.method === "HEAD")) {
      const slug = pathname.replace("/guides/", "").replace(/\/$/, "");
      const guide = TARIFF_GUIDES.find((g) => g.slug === slug);
      if (!guide) return sendJson(req, res, 404, { error: "Guide not found" });
      return sendHtml(req, res, 200, renderGuidePage(guide));
    }

    if (pathname === "/badge.svg" && (req.method === "GET" || req.method === "HEAD")) {
      const query = parsedUrl.searchParams.get("query") || DEFAULT_HTS_QUERY;
      const svg = renderBadgeSvg({ label: `HTS ${query}`, status: "USITC · x402" });
      return sendRaw(req, res, 200, svg, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      });
    }

    if (pathname === "/report" && (req.method === "GET" || req.method === "HEAD")) {
      const query = parsedUrl.searchParams.get("query") || DEFAULT_HTS_QUERY;
      const origin = (parsedUrl.searchParams.get("origin") || DEFAULT_ORIGIN).toUpperCase();
      let report = getSampleDuty();
      try {
        report = await runDutyCalculation({ query, originCountry: origin, destinationCountry: "US", customsValueUsd: 5000 });
      } catch {
        // Fallback to calibrated sample on transient upstream timeouts
      }
      return sendHtml(req, res, 200, renderReportPage({ query, origin, report }));
    }

    if (pathname === "/api/health" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, {
        ok: true,
        service: SERVICE_ID,
        name: SERVICE_NAME,
        version: SERVICE_VERSION,
        canonicalUrl: CANONICAL_URL,
        payTo: PAY_TO_ADDRESS,
        network: "eip155:8453",
        mcpTools: MCP_TOOLS.length,
        paidEndpoints: [
          { path: "/api/tariff/lookup", usd: 0.002 },
          { path: "/api/tariff/duty", usd: 0.003 },
          { path: "/api/tariff/landed-cost", usd: 0.005 },
        ],
      });
    }

    if (pathname === "/api/sample/lookup" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleLookup());
    }
    if (pathname === "/api/sample/duty" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleDuty());
    }
    if (pathname === "/api/sample/landed-cost" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getSampleLandedCost());
    }

    if (pathname === "/api/preview" && req.method === "POST") {
      const body = await readJsonBody(req);
      const mode = String(body.mode || "lookup");
      if (mode === "landed") {
        return sendJson(req, res, 200, getSampleLandedCost());
      }
      if (mode === "duty") {
        return sendJson(req, res, 200, await runDutyCalculation({ ...body, customsValueUsd: Number(body.customsValueUsd || 5000) }));
      }
      return sendJson(req, res, 200, await runHtsLookup({ query: body.query || DEFAULT_HTS_QUERY, limit: 8 }));
    }

    if (pathname === "/api/kit-manifest" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, getKitManifest());
    }

    if (pathname === "/api/sample-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const zip = buildSampleZipBuffer();
      return sendRaw(req, res, 200, zip, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="tariffpulse-sample-kit.zip"',
      });
    }

    if (pathname === "/api/verify-tx" && req.method === "POST") {
      const body = await readJsonBody(req);
      const result = await verifyOnChainStablecoinOrder({ chain: body.chain, txHash: body.txHash });
      return sendJson(req, res, result.status || 200, result);
    }

    if (pathname === "/api/download-kit" && (req.method === "GET" || req.method === "HEAD")) {
      const token = parsedUrl.searchParams.get("token") || "";
      const verified = verifyKitToken(token);
      if (!verified.valid) return sendJson(req, res, 403, { error: verified.reason });
      const zip = buildZipBuffer();
      return sendRaw(req, res, 200, zip, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="tariffpulse-customs-kit-v1.0.zip"',
      });
    }

    // Paid x402 route 1: /api/tariff/lookup ($0.002 Base USDC)
    if (pathname === "/api/tariff/lookup" && (req.method === "GET" || req.method === "POST" || req.method === "HEAD")) {
      const params =
        req.method === "POST"
          ? await readJsonBody(req)
          : {
              query: parsedUrl.searchParams.get("query") ?? parsedUrl.searchParams.get("hts") ?? DEFAULT_HTS_QUERY,
              limit: parsedUrl.searchParams.get("limit") ? Number(parsedUrl.searchParams.get("limit")) : 10,
            };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.lookupAtomic,
        description:
          "Zero-key USITC HTS search with 8-to-10-digit parent duty inheritance, FTA codes & Column 2 flags ($0.002 Base USDC)",
        bazaarMeta: {
          method: req.method === "POST" ? "POST" : "GET",
          queryParams: { query: DEFAULT_HTS_QUERY, limit: "10" },
          bodyParams: { query: DEFAULT_HTS_QUERY, limit: 10 },
          outputExample: getSampleLookup(),
        },
        validateInput: () => {
          const chk = validateLookupParams(params);
          return chk.ok ? null : chk.error;
        },
        runner: () => runHtsLookup(params),
      });
    }

    // Paid x402 route 2: /api/tariff/duty ($0.003 Base USDC)
    if (pathname === "/api/tariff/duty" && (req.method === "GET" || req.method === "POST" || req.method === "HEAD")) {
      const params =
        req.method === "POST"
          ? await readJsonBody(req)
          : {
              query: parsedUrl.searchParams.get("query") ?? parsedUrl.searchParams.get("hts") ?? "6109.10.00.04",
              originCountry: parsedUrl.searchParams.get("originCountry") || DEFAULT_ORIGIN,
              destinationCountry: parsedUrl.searchParams.get("destinationCountry") || DEFAULT_DESTINATION,
              customsValueUsd: parsedUrl.searchParams.get("customsValueUsd")
                ? Number(parsedUrl.searchParams.get("customsValueUsd"))
                : 5000,
              quantity: parsedUrl.searchParams.get("quantity") ? Number(parsedUrl.searchParams.get("quantity")) : 100,
              weightKg: parsedUrl.searchParams.get("weightKg") ? Number(parsedUrl.searchParams.get("weightKg")) : 25,
              transportMode: parsedUrl.searchParams.get("transportMode") || "air",
            };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.dutyAtomic,
        description:
          "Origin-aware USITC import duty, FTA elimination, CBP MPF/HMF, 22-country de minimis & VAT + ECB FX ($0.003 Base USDC)",
        bazaarMeta: {
          method: req.method === "POST" ? "POST" : "GET",
          queryParams: {
            query: "6109.10.00.04",
            originCountry: DEFAULT_ORIGIN,
            destinationCountry: DEFAULT_DESTINATION,
            customsValueUsd: "5000",
          },
          bodyParams: {
            query: "6109.10.00.04",
            originCountry: DEFAULT_ORIGIN,
            destinationCountry: DEFAULT_DESTINATION,
            customsValueUsd: 5000,
          },
          outputExample: getSampleDuty(),
        },
        validateInput: () => {
          const chk = validateDutyParams(params);
          return chk.ok ? null : chk.error;
        },
        runner: () => runDutyCalculation(params),
      });
    }

    // Paid x402 route 3: /api/tariff/landed-cost ($0.005 Base USDC)
    if (pathname === "/api/tariff/landed-cost" && (req.method === "GET" || req.method === "POST" || req.method === "HEAD")) {
      const params =
        req.method === "POST"
          ? await readJsonBody(req)
          : {
              destinationCountry: parsedUrl.searchParams.get("destinationCountry") || DEFAULT_DESTINATION,
              transportMode: parsedUrl.searchParams.get("transportMode") || "ocean",
              allocationMethod: parsedUrl.searchParams.get("allocationMethod") || "hybrid",
              freightUsd: parsedUrl.searchParams.get("freightUsd") ? Number(parsedUrl.searchParams.get("freightUsd")) : 620,
              insuranceUsd: parsedUrl.searchParams.get("insuranceUsd") ? Number(parsedUrl.searchParams.get("insuranceUsd")) : 65,
              skus: [
                { sku: "TEE-COT-VN", hts: "6109.10.00.04", originCountry: "VN", quantity: 500, unitValueUsd: 7, weightKg: 110 },
                { sku: "ANC-HP-MX", hts: "8518.30.20.00", originCountry: "MX", quantity: 200, unitValueUsd: 25, weightKg: 80 },
              ],
            };
      return handlePaidX402Route({
        req,
        res,
        baseUrl,
        amountAtomic: PRICING.landedAtomic,
        description:
          "Multi-SKU shipment landed cost allocation (freight, insurance, USITC duties, MPF/HMF & import VAT) ($0.005 Base USDC)",
        bazaarMeta: {
          method: "POST",
          bodyParams: {
            destinationCountry: "US",
            transportMode: "ocean",
            allocationMethod: "hybrid",
            freightUsd: 620,
            insuranceUsd: 65,
            skus: [
              { sku: "TEE-COT-VN", hts: "6109.10.00.04", originCountry: "VN", quantity: 500, unitValueUsd: 7, weightKg: 110 },
            ],
          },
          outputExample: getSampleLandedCost(),
        },
        validateInput: () => {
          const chk = validateLandedCostParams(params);
          return chk.ok ? null : chk.error;
        },
        runner: () => runLandedCostAllocation(params),
      });
    }

    if (pathname === "/mcp" && req.method === "POST") {
      const rpc = await readJsonBody(req);
      const reply = await handleMcpRequest(rpc, { baseUrl, headers: req.headers });
      if (reply === null) {
        res.writeHead(202, corsHeaders());
        res.end();
        return;
      }
      return sendJson(req, res, 200, reply);
    }

    if (pathname === "/mcp" && (req.method === "GET" || req.method === "HEAD")) {
      return sendJson(req, res, 200, {
        service: SERVICE_ID,
        name: SERVICE_NAME,
        transport: "streamable-http",
        endpoint: `${baseUrl}/mcp`,
        tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
      });
    }

    return sendJson(req, res, 404, { error: "Not found", path: pathname });
  } catch (err) {
    return sendJson(req, res, 500, { error: err?.message || "Internal server error" });
  }
}
