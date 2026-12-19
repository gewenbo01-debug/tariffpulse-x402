#!/usr/bin/env node
import readline from "node:readline";
import { handleMcpRequest } from "../src/mcp.js";
import { getSampleLandedCost, runDutyCalculation, runHtsLookup, runLandedCostAllocation } from "../src/tariffEngine.js";

const args = process.argv.slice(2);

function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--")) return args[idx + 1];
  return fallback;
}

if (args.includes("--stdio")) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const rpc = JSON.parse(trimmed);
      const reply = await handleMcpRequest(rpc);
      if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } })}\n`
      );
    }
  });
} else if (args.includes("--lookup")) {
  const query = getArg("--lookup", "6109.10.00");
  console.log(JSON.stringify(await runHtsLookup({ query }), null, 2));
} else if (args.includes("--duty")) {
  const query = getArg("--duty", "6109.10.00.04");
  const originCountry = getArg("--origin", "VN");
  const destinationCountry = getArg("--dest", "US");
  const customsValueUsd = Number(getArg("--value", "5000"));
  console.log(JSON.stringify(await runDutyCalculation({ query, originCountry, destinationCountry, customsValueUsd }), null, 2));
} else if (args.includes("--landed")) {
  if (args.includes("--sample")) {
    console.log(JSON.stringify(getSampleLandedCost(), null, 2));
  } else {
    const res = await runLandedCostAllocation({
      destinationCountry: getArg("--dest", "US"),
      freightUsd: Number(getArg("--freight", "620")),
      skus: [
        { sku: "TEE-COT-VN", hts: "6109.10.00.04", originCountry: "VN", quantity: 500, unitValueUsd: 7, weightKg: 110 },
        { sku: "ANC-HP-MX", hts: "8518.30.20.00", originCountry: "MX", quantity: 200, unitValueUsd: 25, weightKg: 80 },
      ],
    });
    console.log(JSON.stringify(res, null, 2));
  }
} else {
  console.log(`TariffPulse x402 CLI (https://tariff.psyverse.fun)
Usage:
  tariffpulse-x402 --stdio
  tariffpulse-x402 --lookup 6109.10.00
  tariffpulse-x402 --duty 6109.10.00.04 --origin MX --dest US --value 5000
  tariffpulse-x402 --landed --dest US --freight 620`);
}
