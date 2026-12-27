# TariffPulse x402 — USITC HTS Lookup, FTA Duty & Multi-SKU Landed Cost Engine

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gewenbo01-debug-tariffpulse-x402-d2762630/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gewenbo01-debug-tariffpulse-x402-d2762630)

Zero-API-key USITC Harmonized Tariff Schedule (HTS) lookup, 8-to-10-digit rate inheritance, USMCA/FTA duty elimination, CBP MPF/HMF fees, 22-country de minimis & VAT rules, and multi-SKU landed cost allocation via **Base USDC x402** & **MCP**.

- **Live:** [tariff.psyverse.fun](https://tariff.psyverse.fun)
- **MCP Endpoint:** `https://tariff.psyverse.fun/mcp`
- **All-Kit Bundle ($59):** [sovereign-ai.psyverse.fun](https://sovereign-ai.psyverse.fun)
- **Payment Portal:** [psyverse.fun/payment](https://psyverse.fun/payment)

## Paid x402 Endpoints (Base Mainnet USDC)
| Endpoint | Price | Description |
| :--- | :--- | :--- |
| `GET/POST /api/tariff/lookup` | `$0.002` | Live USITC HTS search with 8-digit rate inheritance, FTA special codes & Column 2 rates |
| `GET/POST /api/tariff/duty` | `$0.003` | Origin-aware duty, FTA elimination, CBP MPF/HMF, 22-country de minimis + VAT & live ECB FX |
| `POST /api/tariff/landed-cost` | `$0.005` | Multi-SKU shipment landed cost allocation by value, weight, hybrid, or unit |

## CLI & stdio MCP
```bash
npx -y github:gewenbo01-debug/tariffpulse-x402 --stdio
npx -y github:gewenbo01-debug/tariffpulse-x402 --lookup 6109.10.00
npx -y github:gewenbo01-debug/tariffpulse-x402 --duty 6109.10.00.04 --origin MX --dest US --value 5000
```

## Self-Hosted Kit ($19 USDC/USDT across 5 EVM Chains or PayPal)
Unlock 8 zero-dependency production modules (`tariffpulse-customs-kit-v1.0.zip`) via `POST /api/verify-tx` or [tariff.psyverse.fun/#kit](https://tariff.psyverse.fun/#kit).
