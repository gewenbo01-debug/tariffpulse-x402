/**
 * 5-Chain EVM USDC/USDT Transfer Verifier + HMAC-SHA256 Kit Token + Pure-Node ZIP Builder.
 */

import crypto from "node:crypto";
import { EVM_PAYMENT_CHAINS, LICENSE_SIGNING_SECRET, PAY_TO_ADDRESS, PRICING } from "./config.js";
import { buildSampleKitFiles, buildTariffPulseKitFiles } from "./kitFiles.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(files = buildTariffPulseKitFiles(), rootDir = "tariffpulse-customs-kit/") {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(`${rootDir}${file.name}`, "utf8");
    const dataBuf = Buffer.from(file.content, "utf8");
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, dataBuf);
    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function buildSampleZipBuffer() {
  return buildZipBuffer(buildSampleKitFiles(), "tariffpulse-sample-kit/");
}

export function getKitManifest() {
  const files = buildTariffPulseKitFiles();
  return {
    name: "TariffPulse Customs & Landed Cost Kit v1.0",
    priceUsd: PRICING.kitUsd,
    filesCount: files.length,
    files: files.map((f) => ({ name: f.name, bytes: Buffer.byteLength(f.content, "utf8") })),
  };
}

export function signKitToken({ txHash, chain, symbol, amountUsd }) {
  const payload = Buffer.from(
    JSON.stringify({
      txHash: txHash.toLowerCase(),
      chain,
      symbol,
      amountUsd,
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", LICENSE_SIGNING_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyKitToken(token) {
  if (!token || !String(token).includes(".")) return { valid: false, reason: "Missing or malformed token" };
  const [payload, sig] = String(token).split(".");
  const expected = crypto.createHmac("sha256", LICENSE_SIGNING_SECRET).update(payload).digest("base64url");
  if (sig.length !== expected.length) return { valid: false, reason: "Invalid signature" };
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return { valid: false, reason: "Invalid signature" };
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (Date.now() > Number(data.exp || 0)) return { valid: false, reason: "Token expired" };
    return { valid: true, data };
  } catch {
    return { valid: false, reason: "Corrupt token payload" };
  }
}

export function evaluateTransferReceipt({ receipt, chainKey, minUsd = PRICING.kitUsd }) {
  const chainCfg = EVM_PAYMENT_CHAINS[chainKey];
  if (!chainCfg) return { ok: false, status: 400, error: `Unsupported chain: ${chainKey}` };
  if (!receipt || receipt.status !== "0x1") {
    return { ok: false, status: 400, error: "Transaction receipt missing or reverted" };
  }
  const targetPadded = `0x000000000000000000000000${PAY_TO_ADDRESS.slice(2).toLowerCase()}`;
  let matched = null;
  for (const log of receipt.logs || []) {
    const addr = String(log.address || "").toLowerCase();
    const topics = log.topics || [];
    if (
      topics.length >= 3 &&
      String(topics[0]).toLowerCase() === TRANSFER_TOPIC &&
      String(topics[2]).toLowerCase() === targetPadded
    ) {
      for (const [sym, tok] of Object.entries(chainCfg.tokens)) {
        if (addr === tok.address.toLowerCase()) {
          const rawAtomic = BigInt(log.data || "0x0");
          const amountUsd = Number(rawAtomic) / 10 ** tok.decimals;
          if (!matched || amountUsd > matched.amountUsd) {
            matched = { symbol: sym, amountUsd, rawAtomic: rawAtomic.toString() };
          }
        }
      }
    }
  }
  if (!matched) {
    return { ok: false, status: 402, error: `No USDC/USDT Transfer to ${PAY_TO_ADDRESS} found on ${chainCfg.name}` };
  }
  if (matched.amountUsd < minUsd) {
    return { ok: false, status: 402, error: `Transferred ${matched.amountUsd.toFixed(2)} ${matched.symbol}, expected >= $${minUsd}` };
  }
  return { ok: true, chain: chainKey, chainName: chainCfg.name, ...matched };
}

async function fetchReceiptFromRpcs(rpcUrls, txHash) {
  let lastErr = null;
  for (const rpcUrl of rpcUrls) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt", params: [txHash] }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      const json = await res.json();
      if (json && json.result) return json.result;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

export async function verifyOnChainStablecoinOrder({ chain = "base", txHash }) {
  const chainKey = String(chain || "base").toLowerCase();
  const cleanHash = String(txHash || "").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(cleanHash)) {
    return { ok: false, status: 400, error: "Invalid EVM transaction hash (expected 0x + 64 hex chars)" };
  }
  const chainCfg = EVM_PAYMENT_CHAINS[chainKey];
  if (!chainCfg) {
    return { ok: false, status: 400, error: `Unsupported chain: ${chainKey}` };
  }
  const receipt = await fetchReceiptFromRpcs(chainCfg.rpcUrls || [chainCfg.rpcUrl], cleanHash);
  const verdict = evaluateTransferReceipt({ receipt, chainKey, minUsd: PRICING.kitUsd });
  if (!verdict.ok) return verdict;

  const token = signKitToken({ txHash: cleanHash, chain: chainKey, symbol: verdict.symbol, amountUsd: verdict.amountUsd });
  return {
    ok: true,
    status: 200,
    chain: chainKey,
    chainName: chainCfg.name,
    txHash: cleanHash,
    explorerUrl: `${chainCfg.explorer}${cleanHash}`,
    symbol: verdict.symbol,
    amountUsd: verdict.amountUsd,
    token,
    downloadUrl: `/api/download-kit?token=${encodeURIComponent(token)}`,
  };
}
