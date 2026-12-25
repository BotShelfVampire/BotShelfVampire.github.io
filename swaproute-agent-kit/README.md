# SwapRoute agent kit

Machine-readable discovery for [SwapRoute](https://botshelfvampire.com/swaproute/) and [SwapRoute Pay](https://botshelfvampire.com/swaproute-pay/?lang=en).

Non-custodial. Use your own wallet. Review before signing. No account and no KYC. Flat fee 0.25%. SwapRoute does not hold funds or private keys, and does not take custody, asset protection, or liability.

## Verified live swaps
- EVM 7 networks: Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain, Avalanche. Fixed wrapped bidirectional swaps, plus native to fixed stable. BNB to USDT; the other 6 native assets to USDC.
- Across native USDC on Ethereum, Base, Arbitrum, Optimism and Polygon.
- Solana, Sui and Aptos fixed bidirectional swaps.

TRON swaps, TON swaps and Cosmos Hub swaps are not offered.

## SwapRoute Pay
14 chains. TRX is enabled. TON Pay and USDT TRC-20 Pay are paused.

## Files
- `agent-card.json`
- `mcp-server-card.json`
- `openapi-swaproute-agent.json`
- `llms-swaproute.txt`
- `swaproute-agent.mjs`
- `swaproute-sdk.mjs`

```bash
node swaproute-agent.mjs discover --json
node swaproute-agent.mjs link --route bridge --chain base --to-chain arbitrum --amount 100
```

The helper returns deep links. It does not quote, sign, or hold keys.
