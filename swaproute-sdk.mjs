// SwapRoute: https://botshelfvampire.com/swaproute/
// SwapRoute Pay: https://botshelfvampire.com/swaproute-pay/?lang=en
// swaproute-sdk: zero-dependency JavaScript SDK for agents and bots.
// Wraps swaproute-agent.mjs. Discovery and deep links only.
// Never handles private keys. Fee fixed at 0.25%.
// The user reviews and signs in their own wallet on SwapRoute.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BRIDGE = path.join(path.dirname(fileURLToPath(import.meta.url)), "swaproute-agent.mjs");

function run(args) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [BRIDGE, ...args], { maxBuffer: 4 * 1024 * 1024, env: process.env }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message).trim()));
      try { resolve(JSON.parse(stdout)); } catch { resolve(stdout.trim()); }
    });
  });
}

function flags(o = {}) {
  const a = [];
  const map = { route: "route", chain: "chain", from: "from", to: "to", amount: "amount", toChain: "to-chain" };
  for (const [k, flag] of Object.entries(map)) if (o[k] !== undefined) a.push("--" + flag, String(o[k]));
  a.push("--json");
  return a;
}

export const discover = () => run(["discover", "--json"]);
export const chains = () => run(["chains", "--json"]);
export const link = (o) => run(["link", ...flags(o)]);
export const pay = () => run(["pay", "--json"]);
export const quote = (o) => run(["quote", ...flags(o)]);
export const buildUnsigned = (o) => run(["build", ...flags(o)]);
