#!/usr/bin/env node
// SwapRoute agent bridge for AI agents, developer tools and scripts.
// Node.js >= 20. Zero dependencies.
//
// Discovery and deep links only. This file does not quote through older
// aggregator packages, does not build transactions, and never reads,
// stores or asks for private keys. The user reviews and signs in their
// own wallet on SwapRoute.
//
// Verified live browser scope (Stage 2K):
// - EVM 7 chains: fixed wrapped bidirectional swaps, plus native -> fixed stable
// - Across native USDC on 5 chains
// - Solana, Sui and Aptos fixed bidirectional swaps
// - SwapRoute Pay: 14 chains. TRX is enabled. TON Pay and USDT TRC-20 Pay are paused.
// Fee is fixed at 0.25%. No account. No KYC. Non-custodial.

const VERSION = "2k.1.0";
const FEE_BPS = 25;
const SWAP = "https://botshelfvampire.com/swaproute/";
const PAY = "https://botshelfvampire.com/swaproute-pay/?lang=en";

const EVM = {
  ethereum: { wrapped: "WETH", stable: "USDC", native: "ETH" },
  base: { wrapped: "WETH", stable: "USDC", native: "ETH" },
  arbitrum: { wrapped: "WETH", stable: "USDC", native: "ETH" },
  optimism: { wrapped: "WETH", stable: "USDC", native: "ETH" },
  polygon: { wrapped: "WPOL", stable: "USDC", native: "POL" },
  bnb: { wrapped: "WBNB", stable: "USDT", native: "BNB" },
  avalanche: { wrapped: "WAVAX", stable: "USDC", native: "AVAX" },
};
const ACROSS = ["ethereum", "base", "arbitrum", "optimism", "polygon"];
const BLOCKED = new Set(["tron", "ton", "cosmos", "cosmoshub", "atom", "trx"]);

const HELP = `SwapRoute agent bridge ${VERSION}
Non-custodial. Fee fixed at 0.25%. No KYC. Deep links only; the user signs in their own wallet.

Usage:
  swaproute-agent discover [--json]
  swaproute-agent chains [--json]
  swaproute-agent link [--route evm|evm-native|bridge|solana|solana-reverse|sui|sui-reverse|aptos|aptos-reverse] [--chain <chain>] [--from <token>] [--to <token>] [--to-chain <chain>] [--amount <n>] [--json]
  swaproute-agent pay [--json]
  swaproute-agent quote ...     Same as link. Does not fetch a quote. The page shows the quote before signing.
  swaproute-agent build ...     Same as link. Does not build a transaction. The page prepares the unsigned transaction for the user's wallet.

Unsupported and not offered: TRON swaps, TON swaps, Cosmos Hub swaps, TON Pay, USDT TRC-20 Pay.
`;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

function fail(msg, code = 2) {
  process.stderr.write(JSON.stringify({ error: msg }) + "\n");
  process.exit(code);
}

function scope() {
  return {
    name: "SwapRoute",
    bridgeVersion: VERSION,
    release: "Stage 2K verified live browser scope",
    summary: "Non-custodial crypto swaps and payment links. Use your own wallet (Trust Wallet, MetaMask, Phantom, TronLink and others). Review the transaction before signing. No custody, no private-key storage, no asset protection or liability assumed by SwapRoute. No account and no KYC. Flat fee 0.25%.",
    audience: "Global. An external wallet-to-wallet swap tool for traders who swap before depositing to, or after withdrawing from, an overseas broker.",
    fee: { bps: FEE_BPS, percent: 0.25, type: "flat" },
    custody: "none",
    privateKeys: "never stored",
    kyc: false,
    pages: { swaproute: SWAP, pay: PAY },
    swaps: {
      evmWrappedBidirectional: Object.fromEntries(Object.entries(EVM).map(([k, v]) => [k, v.stable + " <-> " + v.wrapped])),
      evmNativeToStable: Object.fromEntries(Object.entries(EVM).map(([k, v]) => [k, v.native + " -> " + v.stable])),
      acrossUsdc: ACROSS,
      solana: ["SOL -> USDC", "USDC -> SOL"],
      sui: ["SUI -> USDC", "USDC -> SUI"],
      aptos: ["APT -> USDC", "USDC -> APT"],
    },
    pay: {
      url: PAY,
      chains: 14,
      enabled: ["Ethereum", "Base", "Arbitrum", "Optimism", "Polygon", "BNB Chain", "Avalanche", "Solana", "Sui", "Aptos", "Bitcoin", "Litecoin", "Cosmos Hub", "TRON (TRX)"],
      paused: ["TON Pay", "USDT TRC-20 Pay"],
      note: "Payment links send funds from the payer's wallet to the recipient's wallet. Cosmos Hub is a payment network here, not a swap route.",
    },
    notOffered: ["TRON swaps", "TON swaps", "Cosmos Hub swaps", "TON Pay", "USDT TRC-20 Pay"],
    signing: "Deep links only prefill the form. Nothing is quoted or signed by this bridge. The user reviews and signs in their own wallet.",
  };
}

function amountOk(amount) {
  return amount === undefined || amount === true || /^[0-9]{1,12}(?:\.[0-9]{1,6})?$/.test(String(amount));
}

function deepLink(o) {
  const route = String(o.route || "").toLowerCase();
  const chain = String(o.chain || "").toLowerCase();
  const toChain = o["to-chain"] ? String(o["to-chain"]).toLowerCase() : "";
  const from = o.from ? String(o.from).toUpperCase() : "";
  const to = o.to ? String(o.to).toUpperCase() : "";
  if ([chain, toChain, route].some((x) => BLOCKED.has(x)) || ["TRON", "TON", "ATOM"].includes(from) || ["TRON", "TON", "ATOM"].includes(to)) {
    fail("That route is not a verified live SwapRoute swap. TRON, TON and Cosmos Hub swaps are not offered.");
  }
  if (!amountOk(o.amount)) fail("amount must be a plain decimal");

  const q = new URLSearchParams();
  let chosen = route;
  if (!chosen) {
    if (toChain && toChain !== chain) chosen = "bridge";
    else if (chain === "solana") chosen = from === "USDC" ? "solana-reverse" : "solana";
    else if (chain === "sui") chosen = from === "USDC" ? "sui-reverse" : "sui";
    else if (chain === "aptos") chosen = from === "USDC" ? "aptos-reverse" : "aptos";
    else if (chain && EVM[chain] && from === EVM[chain].native) chosen = "evm-native";
    else chosen = "evm";
  }

  if (chosen === "bridge") {
    const src = chain || from.toLowerCase();
    const dst = toChain || to.toLowerCase();
    if (!ACROSS.includes(src) || !ACROSS.includes(dst) || src === dst) {
      fail("Across USDC bridge is limited to Ethereum, Base, Arbitrum, Optimism and Polygon, and the two networks must differ.");
    }
    q.set("route", "bridge");
    q.set("from", src);
    q.set("to", dst);
  } else if (chosen === "evm" || chosen === "evm-native") {
    const net = chain || "ethereum";
    if (!EVM[net]) fail("EVM network must be one of: " + Object.keys(EVM).join(", "));
    const spec = EVM[net];
    q.set("route", chosen);
    if (chosen === "evm") {
      const a = from || spec.stable;
      const b = to || spec.wrapped;
      const pair = new Set([spec.stable, spec.wrapped]);
      if (!pair.has(a) || !pair.has(b) || a === b) fail(net + " wrapped swaps are " + spec.stable + " <-> " + spec.wrapped);
      q.set("from", a);
      q.set("to", b);
    } else {
      q.set("from", spec.native);
      q.set("to", spec.stable);
    }
  } else if (["solana", "solana-reverse", "sui", "sui-reverse", "aptos", "aptos-reverse"].includes(chosen)) {
    q.set("route", chosen);
  } else {
    fail("unknown route: " + chosen);
  }

  if (o.amount !== undefined && o.amount !== true) q.set("amount", String(o.amount));
  return {
    url: SWAP + "?" + q.toString(),
    pay: PAY,
    feeBps: FEE_BPS,
    custody: "none",
    note: "Deep link only. It prefills the form. The user reviews the quote and signs in their own wallet.",
  };
}

function print(obj, json) {
  if (json) process.stdout.write(JSON.stringify(obj, null, 2) + "\n");
  else if (obj.url) process.stdout.write(obj.url + "\n");
  else process.stdout.write(JSON.stringify(obj, null, 2) + "\n");
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const cmd = o._[0];
  if (o["fee-bps"] !== undefined && String(o["fee-bps"]) !== String(FEE_BPS)) {
    fail("fee is fixed at 25 bps (0.25%)");
  }
  if (!cmd || cmd === "help" || o.help) {
    process.stdout.write(HELP);
    return;
  }
  if (cmd === "discover") return print(scope(), true);
  if (cmd === "chains") return print(scope().swaps, true);
  if (cmd === "pay") return print({ url: PAY, ...scope().pay }, true);
  if (cmd === "link" || cmd === "quote" || cmd === "build") return print(deepLink(o), Boolean(o.json) || cmd !== "link");
  fail("unknown command: " + cmd);
}

main();
