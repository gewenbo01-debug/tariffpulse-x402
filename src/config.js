/**
 * Core configuration for TariffPulse x402
 * (Zero-API-Key USITC HTS Lookup, FTA & MPF/HMF Duty Oracle, 22-Country De Minimis & Multi-SKU Landed Cost Engine).
 */

export const SERVICE_ID = "tariffpulse-x402";
export const SERVICE_NAME = "TariffPulse x402";
export const SERVICE_VERSION = "1.0.0";
export const CANONICAL_URL = "https://tariff.psyverse.fun";
export const GITHUB_REPO_URL = "https://github.com/gewenbo01-debug/tariffpulse-x402";
export const GLAMA_CONNECTOR_URL =
  "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/tariffpulse-x402";
export const GLAMA_BADGE_URL =
  "https://glama.ai/mcp/connectors/io.github.gewenbo01-debug/tariffpulse-x402/badges/score.svg";
export const HUB_URL = "https://sovereign-ai.psyverse.fun";

export const PAY_TO_ADDRESS = "0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C";
export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";
export const PAYMENT_PORTAL = "https://psyverse.fun/payment";
export const PAYPAL_URL = "https://paypal.me/gewenbo888/19";

export const LICENSE_SIGNING_SECRET =
  process.env.TARIFFPULSE_LICENSE_SECRET || "tariffpulse-x402-customs-secret-2026";

export const PRICING = {
  lookupAtomic: "2000", // $0.002 USDC on Base
  dutyAtomic: "3000", // $0.003 USDC on Base
  landedAtomic: "5000", // $0.005 USDC on Base
  kitUsd: 19,
  kitAtomic: 19_000_000,
};

export const USITC_SEARCH_URL = "https://hts.usitc.gov/reststop/search";
export const FRANKFURTER_LATEST_URL = "https://api.frankfurter.dev/v1/latest";

export const DEFAULT_HTS_QUERY = "6109.10.00";
export const DEFAULT_ORIGIN = "VN";
export const DEFAULT_DESTINATION = "US";
export const USER_AGENT = "Mozilla/5.0 (compatible; TariffPulse/1.0)";

export const SAMPLE_QUERIES = [
  { query: "6109.10.00", label: "6109.10.00 · Cotton T-Shirts (16.5% General / FTA Free)" },
  { query: "8518.30.20.00", label: "8518.30.20.00 · Headphones & Earphones" },
  { query: "lithium", label: "lithium · Lithium & Compounds (Chapter 28)" },
  { query: "8541.43", label: "8541.43 · Photovoltaic / Solar Cells" },
];

export const EVM_PAYMENT_CHAINS = {
  base: {
    name: "Base Mainnet",
    chainId: 8453,
    rpcUrl: "https://mainnet.base.org",
    rpcUrls: ["https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://1rpc.io/base"],
    tokens: { USDC: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 } },
    explorer: "https://basescan.org/tx/",
  },
  arbitrum: {
    name: "Arbitrum One",
    chainId: 42161,
    rpcUrl: "https://arb1.arbitrum.io/rpc",
    rpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com", "https://1rpc.io/arb"],
    tokens: {
      USDC: { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      USDT: { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
    },
    explorer: "https://arbiscan.io/tx/",
  },
  optimism: {
    name: "Optimism",
    chainId: 10,
    rpcUrl: "https://mainnet.optimism.io",
    rpcUrls: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com", "https://1rpc.io/op"],
    tokens: {
      USDC: { address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimals: 6 },
      USDT: { address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", decimals: 6 },
    },
    explorer: "https://optimistic.etherscan.io/tx/",
  },
  polygon: {
    name: "Polygon PoS",
    chainId: 137,
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    rpcUrls: ["https://polygon-bor-rpc.publicnode.com", "https://1rpc.io/matic", "https://polygon-rpc.com"],
    tokens: {
      USDC: { address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 },
      USDT: { address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimals: 6 },
    },
    explorer: "https://polygonscan.com/tx/",
  },
  ethereum: {
    name: "Ethereum Mainnet",
    chainId: 1,
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    rpcUrls: ["https://ethereum-rpc.publicnode.com", "https://1rpc.io/eth", "https://cloudflare-eth.com"],
    tokens: {
      USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      USDT: { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
    },
    explorer: "https://etherscan.io/tx/",
  },
};

export const TARIFF_GUIDES = [
  {
    slug: "usitc-hts-tariff-lookup-api-x402",
    title: "Zero-Key USITC Harmonized Tariff Schedule (HTS) Lookup API ($0.002)",
    description:
      "Query live USITC HTS tariff codes with 8-digit-to-10-digit duty rate inheritance, FTA special program parsing, and Column 2 flags via x402 & MCP.",
    summary:
      "Commercial HS code and tariff APIs charge $99-$500/mo plus seat fees for public USITC tariff schedules, while raw HTS rows leave 10-digit statistical suffixes blank. TariffPulse automatically inherits 8-digit parent rates, expands 4/6-digit headings, and exposes FTA eligibility from $0.002 Base USDC.",
    faqs: [
      {
        q: "How does 8-digit-to-10-digit HTS rate inheritance work?",
        a: "In the USITC Harmonized Tariff Schedule, general, special, and Column 2 rates sit on the 8-digit subheading (such as 6109.10.00) while 10-digit statistical suffixes (like 6109.10.00.04) carry units of quantity and leave duty strings empty. TariffPulse resolves the parent subheading automatically.",
      },
      {
        q: "Does TariffPulse require a USITC or commercial API key?",
        a: "No. TariffPulse connects directly to the public USITC Reststop HTS API and Frankfurter ECB FX feeds with zero third-party API keys.",
      },
    ],
  },
  {
    slug: "multi-sku-landed-cost-allocation-api",
    title: "Multi-SKU Customs Duty, MPF, HMF & Landed Cost Allocation API ($0.005)",
    description:
      "Allocate ocean/air freight, insurance, US MPF (0.3464%), HMF (0.125%), customs duties, and destination VAT across up to 25 SKUs in one API call.",
    summary:
      "E-commerce ERP bots and import procurement agents need per-SKU landed unit cost before placing factory POs. TariffPulse computes USITC duties per SKU, applies CBP MPF ($32.71-$634.62) and ocean HMF (0.125%), checks destination de minimis rules, and splits shared freight by value, weight, hybrid, or unit count.",
    faqs: [
      {
        q: "What US customs fees are included in formal entries?",
        a: "TariffPulse includes Merchandise Processing Fee (MPF at 0.3464% clamped between $32.71 and $634.62 for formal entries over $2,500) and Harbor Maintenance Fee (HMF at 0.125% for ocean freight shipments).",
      },
      {
        q: "Which allocation methods are supported for multi-SKU freight?",
        a: "You can allocate freight and insurance proportionally by customs value, gross weight (kg), 50/50 hybrid, or unit quantity.",
      },
    ],
  },
  {
    slug: "fta-usmca-special-tariff-program-parser",
    title: "USMCA, KORUS & FTA Preferential Tariff Eligibility Parser",
    description:
      "Decode USITC Column 1 Special program codes (S, KR, AU, SG, CL, CO, IL, PE, PA) and Column 2 statutory rates for cross-border sourcing.",
    summary:
      "Sourcing the same SKU from Vietnam, Mexico, South Korea, or China yields radically different import duties. TariffPulse parses USITC Special column program symbols against the origin ISO country code and flags Column 2 embargo/PNTR-revoked jurisdictions.",
    faqs: [
      {
        q: "How does TariffPulse detect USMCA or Korea FTA duty-free eligibility?",
        a: "TariffPulse parses the USITC special column tokens (such as S for USMCA CA/MX, KR for South Korea, AU for Australia, SG for Singapore) and checks whether the origin ISO-2 code qualifies for Free or reduced preferential duty subject to Rules of Origin.",
      },
    ],
  },
  {
    slug: "global-de-minimis-import-vat-gst-thresholds",
    title: "22-Country Import De Minimis & VAT/GST Thresholds for Cross-Border Trade",
    description:
      "Evaluate customs duty and VAT/GST de minimis thresholds across US, UK, EU IOSS, Canada, Australia, Japan, Singapore, Brazil, and more.",
    summary:
      "Cross-border B2C and D2C shippers frequently confuse duty-free de minimis thresholds with VAT/GST collection rules (like UK £135 and EU €150 IOSS where VAT applies from $0). TariffPulse separates duty de minimis from tax de minimis across 22 major trade lanes.",
    faqs: [
      {
        q: "Why does EU IOSS or UK shipping still owe VAT below €150 / £135?",
        a: "Both the EU and UK abolished low-value consignment VAT relief: goods below €150 / £135 may be exempt from customs duty, but import VAT still applies at checkout or customs clearance.",
      },
    ],
  },
  {
    slug: "self-host-customs-landed-cost-kit-usdc",
    title: "Self-Host the $19 TariffPulse Customs & Landed Cost Kit (5-Chain USDC)",
    description:
      "Unlock 8 production JavaScript modules for USITC HTS parsing, MPF/HMF, 22-country VAT/de minimis, and multi-SKU landed cost allocation.",
    summary:
      "Prefer unlimited local execution inside your Shopify app, ERP, or agent fleet? Pay $19 once in USDC/USDT across 5 EVM chains or PayPal to download the zero-dependency TariffPulse Customs Kit ZIP.",
    faqs: [
      {
        q: "How do I unlock the $19 self-hosted kit?",
        a: "Send $19 USDC or USDT on Base, Arbitrum, Optimism, Polygon, or Ethereum to 0x240C74A953Fc04Fe8cD713c68b53e94d9b449F8C and submit the transaction hash to POST /api/verify-tx.",
      },
    ],
  },
];
