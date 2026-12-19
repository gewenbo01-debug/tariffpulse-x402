import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PAY_TO_ADDRESS, EVM_PAYMENT_CHAINS } from "../src/config.js";
import { routeRequest } from "../src/router.js";
import {
  computeDutyBreakdown,
  enrichHtsRowsWithInheritance,
  parseDutyRate,
  parseSpecialPrograms,
  validateDutyParams,
  validateLandedCostParams,
  validateLookupParams,
} from "../src/tariffEngine.js";
import {
  buildSampleZipBuffer,
  buildZipBuffer,
  evaluateTransferReceipt,
  signKitToken,
  verifyKitToken,
} from "../src/txVerifier.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

test("Duty parser, 8-digit inheritance, FTA & CBP MPF/HMF rules work deterministically", () => {
  const rate = parseDutyRate("32¢/kg + 10%");
  assert.equal(rate.adValoremPct, 10);
  assert.equal(rate.specificUsdPerKg, 0.32);

  const fta = parseSpecialPrograms("Free (AU,BH,CL,CO,IL,JO,KR,MA,OM,P,PA,PE,S,SG)");
  assert.ok(fta.freeCodes.includes("S"));
  assert.ok(fta.freeCodes.includes("KR"));

  const rows = enrichHtsRowsWithInheritance([
    { htsno: "6109.10.00", general: "16.5%", special: "Free (AU,KR,S)", other: "90%", description: "Of cotton" },
    { htsno: "6109.10.00.04", general: "", special: "", other: "", units: ["doz.", "kg"], description: "All white tee" },
  ]);
  assert.equal(rows[1].generalRate, "16.5%");
  assert.equal(rows[1].inheritedFrom8Digit, "6109.10.00");

  // VN uses Column 1 General (16.5%) + Formal MPF ($32.71 min on $5000) + Ocean HMF (0.125% = $6.25)
  const vnDuty = computeDutyBreakdown({
    htsLine: rows[1],
    originCountry: "VN",
    destinationCountry: "US",
    customsValueUsd: 5000,
    transportMode: "ocean",
  });
  assert.equal(vnDuty.baseDutyUsd, 825);
  assert.equal(vnDuty.mpfUsd, 32.71);
  assert.equal(vnDuty.hmfUsd, 6.25);

  // MX qualifies under USMCA (code S) -> Free!
  const mxDuty = computeDutyBreakdown({
    htsLine: rows[1],
    originCountry: "MX",
    destinationCountry: "US",
    customsValueUsd: 5000,
    transportMode: "air",
  });
  assert.equal(mxDuty.baseDutyUsd, 0);
  assert.ok(mxDuty.ftaProgram?.eligibleInSchedule);

  // Pre-billing parameter checks
  assert.equal(validateLookupParams({ query: "a" }).ok, false);
  assert.equal(validateDutyParams({ query: "6109.10", originCountry: "INVALID" }).ok, false);
  assert.equal(validateLandedCostParams({ skus: [] }).ok, false);
});

test("txVerifier ZIP integrity, HMAC tokens, and Arbitrum USDT receipt evaluation work", () => {
  const zip = buildZipBuffer();
  const sampleZip = buildSampleZipBuffer();
  assert.ok(zip.length > 2000);
  assert.ok(sampleZip.length > 300);

  // Verify ZIP with Python zipfile.testzip()
  const testRes = execFileSync(
    "python3",
    [
      "-c",
      "import io, sys, zipfile; z = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; print(len(z.namelist()))",
    ],
    { input: zip }
  )
    .toString()
    .trim();
  assert.equal(Number(testRes), 8);

  const tok = signKitToken({ txHash: "0x" + "a".repeat(64), chain: "arbitrum", symbol: "USDT", amountUsd: 19 });
  assert.equal(verifyKitToken(tok).valid, true);
  assert.equal(verifyKitToken(tok + "tamper").valid, false);

  const arbUsdt = EVM_PAYMENT_CHAINS.arbitrum.tokens.USDT.address;
  const paddedPayTo = "0x000000000000000000000000" + PAY_TO_ADDRESS.slice(2).toLowerCase();
  const receipt = {
    status: "0x1",
    logs: [
      {
        address: arbUsdt,
        topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", "0x" + "0".repeat(64), paddedPayTo],
        data: "0x" + (19_000_000).toString(16).padStart(64, "0"),
      },
    ],
  };
  const verdict = evaluateTransferReceipt({ receipt, chainKey: "arbitrum", minUsd: 19 });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.symbol, "USDT");
  assert.equal(verdict.amountUsd, 19);
});

test("HTTP router serves HTML, discovery, 402-first endpoints, sample ZIP, and MCP cleanly", async () => {
  const srv = http.createServer((req, res) => routeRequest(req, res));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.ok(html.includes("tracker.js"));
    assert.ok(html.includes("glama.ai/mcp/connectors/io.github.gewenbo01-debug/tariffpulse-x402"));

    for (const p of ["/.well-known/x402.json", "/.well-known/mcp.json", "/openapi.json", "/llms.txt", "/sitemap.xml", "/api/health", "/api/sample/lookup", "/api/sample/duty", "/api/sample/landed-cost"]) {
      const r = await fetch(`${base}${p}`);
      assert.equal(r.status, 200, `${p} expected 200`);
      const h = await fetch(`${base}${p}`, { method: "HEAD" });
      assert.equal(h.status, 200, `HEAD ${p} expected 200`);
    }

    for (const [ep, method] of [["/api/tariff/lookup", "GET"], ["/api/tariff/duty", "GET"], ["/api/tariff/landed-cost", "POST"]]) {
      const r = await fetch(`${base}${ep}`, { method, headers: { "Content-Type": "application/json" }, body: method === "POST" ? JSON.stringify({}) : undefined });
      assert.equal(r.status, 402, `${ep} expected 402`);
      assert.ok(r.headers.get("payment-required"), `${ep} missing PAYMENT-REQUIRED`);
    }

    const mcpList = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(mcpList.status, 200);
    const mcpJson = await mcpList.json();
    assert.equal(mcpJson.result.tools.length, 6);
    assert.ok(mcpJson.result.tools.every((t) => t.annotations?.readOnlyHint === true));
  } finally {
    srv.close();
  }
});

test("CLI --stdio MCP roundtrip works cleanly", async () => {
  const child = spawn(process.execPath, [path.join(PROJECT_ROOT, "bin", "cli.mjs"), "--stdio"], { stdio: ["pipe", "pipe", "pipe"] });
  const out = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("stdio timeout")), 5000);
    child.stdout.on("data", (d) => {
      buf += d.toString("utf8");
      if (buf.includes("\n")) {
        clearTimeout(timer);
        resolve(buf.trim());
      }
    });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "preview_tariff_sample", arguments: { mode: "landed-cost" } } }) + "\n");
  });
  child.kill();
  const parsed = JSON.parse(out);
  assert.equal(parsed.id, 9);
  assert.ok(parsed.result.content[0].text.includes("TEE-COT-VN"));
});
