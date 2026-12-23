// SwapRoute Sui swap panel. Routes through the public Cetus Aggregator API (router v3).
// Non-custodial: the transaction is built in the browser and signed and sent by the user's own Sui wallet.
// One click on "Swap" fetches the quote and opens one confirmation screen; only
// "Confirm swap" asks the wallet to connect and then to sign.
// The fee (0.25%, 2500 parts per million of the output) and its recipient are fixed here and never read from the URL, cookies or storage.
import { AggregatorClient, Transaction, SuiGraphQLClient } from "./sui-sdk.bundle.js";

const FEE_RECIPIENT = "0x711ec17bc04d82d6b9da72922647c71772973de42a84c9c89ebf6f08fa582557";
const FEE_PPM = 2500;
const SLIPPAGE = 0.01;
const AGG_PKG = "0xffd4058af7d6f6d66c335930cced8c91e38ec943e2392232aee27e8127e684e9";
const TOKENS = {
  SUI: ["0x2::sui::SUI", 9],
  USDC: ["0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC", 6],
  USDT: ["0x375f70cf2ae4c00bf37117d0c85a2c71545e6ee05c4a5c7d282cd66a4504b068::usdt::USDT", 6],
  CETUS: ["0x06864a6f921804860930db6ddbe2e16acdf8504495ea7481637a1c8b9a8fe54b::cetus::CETUS", 9],
  WAL: ["0x356a26eb9e012a68958082340d4c4116e7f55615cf27affcff209cf0ae544f59::wal::WAL", 9],
  DEEP: ["0xdeeb7a4662eec9f2f3def03fb937a663dddaa2e215b8078a284d026b7946c270::deep::DEEP", 6],
  SCA: ["0x7016aae72cfc67f2fadf55769c0a7dd54291a583b63051a5ed71081cce836ac6::sca::SCA", 9],
  NAVX: ["0xa99b8952d4f7d947ea77fe0ecdcc9e5fc0bcab2841d6e2a5aa00c3044e5544b5::navx::NAVX", 9],
  IKA: ["0x7262fb2f7a3a14c888c438a3cd9b912469a58cf60f367352c46584262e8299aa::ika::IKA", 9],
  HAEDAL: ["0x3a304c7feba2d819ea57c3542d68439ca2c386ba02159c740f7b406e592c62ea::haedal::HAEDAL", 9],
  USDSUI: ["0x44f838219cf67b058f3b37907b655f226153c18e33dfcd0da559a844fea9b1c1::usdsui::USDSUI", 6],
};
const ALLOWED_CMDS = new Set(["SplitCoins", "MergeCoins", "MoveCall", "TransferObjects"]);
const $ = (id) => document.getElementById(id);
const gql = new SuiGraphQLClient({ url: "https://graphql.mainnet.sui.io/graphql", network: "mainnet" });
const agg = new AggregatorClient({ overlayFeeRate: 0.0025, overlayFeeReceiver: FEE_RECIPIENT });

let last = null, busy = false;
let wallet = null, account = null;
const wallets = new Map();

// ---- Wallet Standard discovery (no dependency) ----
function addWallets(list) {
  for (const w of list) {
    if (!w || !w.features) continue;
    const chains = w.chains || [];
    if (!chains.some((c) => String(c).startsWith("sui:"))) continue;
    if (!w.features["standard:connect"]) continue;
    if (!w.features["sui:signAndExecuteTransaction"] && !w.features["sui:signAndExecuteTransactionBlock"]) continue;
    wallets.set(w.name, w);
  }
}
try {
  window.addEventListener("wallet-standard:register-wallet", (e) => {
    try { e.detail.register({ register: (...ws) => addWallets(ws) }); } catch (_) {}
  });
  window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register: (...ws) => addWallets(ws) } }));
} catch (_) {}

function status(msg, err) { const el = $("sw-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
function cstatus(msg, err) { const el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
function short(a) { return a ? a.slice(0, 6) + "\u2026" + a.slice(-4) : ""; }
function showWallet() { $("sw-wallet").textContent = account ? short(account.address) : ""; }

const names = Object.keys(TOKENS);
for (const [id, def] of [["sw-ft", "SUI"], ["sw-tt", "USDC"]]) {
  const sel = $(id);
  for (const t of names) { const o = document.createElement("option"); o.value = t; o.textContent = t; sel.appendChild(o); }
  sel.value = def;
}
function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
["sw-ft", "sw-tt", "sw-amt"].forEach((id) => $(id).addEventListener("change", reset));
$("sw-ft").addEventListener("change", () => { if ($("sw-ft").value === $("sw-tt").value) $("sw-tt").value = names.find((n) => n !== $("sw-ft").value); });
$("sw-tt").addEventListener("change", () => { if ($("sw-ft").value === $("sw-tt").value) $("sw-ft").value = names.find((n) => n !== $("sw-tt").value); });

function toBase(amount, dec) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split("."), frac = (parts[1] || "").slice(0, dec).padEnd(dec, "0");
  const v = BigInt(parts[0] || "0") * (10n ** BigInt(dec)) + BigInt(frac || "0");
  return v > 0n ? v : null;
}
function fromBase(v, dec, maxFrac) {
  v = BigInt(v);
  const base = 10n ** BigInt(dec);
  const whole = v / base;
  let frac = (v % base).toString().padStart(dec, "0").slice(0, maxFrac == null ? dec : maxFrac).replace(/0+$/, "");
  return frac ? whole.toString() + "." + frac : whole.toString();
}
function b64ToBytes(b64) { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function hex(bytes) { return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""); }
function norm(t) { return String(t || "").toLowerCase().replace(/^0x0*/, "0x"); }

// Checks the built transaction: sender is the connected wallet, the aggregator swap context carries exactly
// the 0.25% fee to the fixed recipient, and nothing is transferred anywhere except back to the sender.
async function verifyTx(tx, sender, fromType) {
  const j = JSON.parse(await tx.toJSON({ client: gql }));
  if (!j.sender || j.sender.toLowerCase() !== sender.toLowerCase()) throw new Error("The transaction sender is not your wallet.");
  const inputAddr = (arg) => {
    if (!arg || arg.Input === undefined) return null;
    const inp = j.inputs[arg.Input];
    return inp && inp.Pure ? hex(b64ToBytes(inp.Pure.bytes)) : null;
  };
  let ctx = 0, confirm = 0;
  for (const c of j.commands) {
    const kind = Object.keys(c)[0];
    if (!ALLOWED_CMDS.has(kind)) throw new Error("The transaction contains an unexpected command.");
    if (kind === "TransferObjects") {
      const to = inputAddr(c.TransferObjects.address);
      if (to !== sender.toLowerCase().slice(2)) throw new Error("The transaction transfers objects to an unexpected address.");
    }
    if (kind !== "MoveCall") continue;
    const mc = c.MoveCall;
    if (mc.module === "router" && mc.function === "new_swap_context_v3") {
      ctx++;
      if (mc.package.toLowerCase() !== AGG_PKG) throw new Error("The transaction uses an unexpected aggregator package.");
      if (norm((mc.typeArguments || [])[0]) !== norm(fromType)) throw new Error("The transaction input coin does not match.");
      const rateBytes = (() => { const a = mc.arguments[6]; const inp = a && a.Input !== undefined ? j.inputs[a.Input] : null; return inp && inp.Pure ? b64ToBytes(inp.Pure.bytes) : null; })();
      if (!rateBytes || rateBytes.length !== 4) throw new Error("The fee rate could not be read.");
      const rate = new DataView(rateBytes.buffer, rateBytes.byteOffset, 4).getUint32(0, true);
      if (rate !== FEE_PPM) throw new Error("The fee rate is not 0.25%.");
      const recv = inputAddr(mc.arguments[7]);
      if (recv !== FEE_RECIPIENT.slice(2)) throw new Error("The fee recipient does not match.");
    }
    if (mc.module === "router" && mc.function === "confirm_swap_v3") confirm++;
  }
  if (ctx !== 1 || confirm !== 1) throw new Error("The transaction does not contain exactly one checked swap.");
  return true;
}

async function getQuote() {
  if (busy) return;
  const f = $("sw-ft").value, t = $("sw-tt").value;
  if (f === t) { status("Choose two different tokens.", true); return; }
  const amount = toBase($("sw-amt").value, TOKENS[f][1]);
  if (!amount) { status("Enter an amount.", true); return; }
  busy = true; status("Getting a route\u2026");
  try {
    const r = await agg.findRouters({ from: TOKENS[f][0], target: TOKENS[t][0], amount: amount.toString(), byAmountIn: true });
    if (!r || r.error || !r.paths || !r.paths.length || r.insufficientLiquidity) throw new Error("No route found for this pair and amount.");
    const out = BigInt(r.amountOut.toString());
    const fee = BigInt(r.overlayFee || 0);
    if (fee <= 0n) throw new Error("The route did not include the 0.25% fee.");
    const gross = out + fee;
    if (fee * 1000000n < gross * BigInt(FEE_PPM - 1) || fee * 1000000n > gross * BigInt(FEE_PPM + 1) + 1000000n) throw new Error("The route fee is not 0.25%.");
    last = { f, t, amount, route: r, out, fee };
    $("sw-preview").textContent = fromBase(out, TOKENS[t][1], 6) + " " + t;
    status("");
    openModal();
  } catch (e) {
    last = null; $("sw-preview").textContent = "-";
    status(e && e.message ? e.message : "The quote failed.", true);
  } finally { busy = false; }
}

function openModal() {
  if (!last) return;
  const td = TOKENS[last.t][1];
  $("cf-pay").textContent = fromBase(last.amount, TOKENS[last.f][1]) + " " + last.f;
  $("cf-recv").textContent = fromBase(last.out, td, 6) + " " + last.t;
  $("cf-min").textContent = fromBase((last.out * 99n) / 100n, td, 6) + " " + last.t;
  $("cf-route").textContent = Array.from(new Set(last.route.paths.map((p) => p.provider))).join(", ");
  $("cf-fee").textContent = fromBase(last.fee, td, 6) + " " + last.t;
  $("cf-feeto").textContent = FEE_RECIPIENT;
  $("cf-recvto").textContent = account ? account.address : "Chosen when you connect your wallet";
  $("cf-wallets").textContent = "";
  cstatus("");
  $("sw-modal").hidden = false;
  $("cf-confirm").focus();
}
function closeModal() { $("sw-modal").hidden = true; }

function pickWallet() {
  const list = Array.from(wallets.values());
  if (!list.length) throw new Error("No Sui wallet found in this browser. Install a Sui wallet extension to swap.");
  if (list.length === 1) return Promise.resolve(list[0]);
  return new Promise((resolve) => {
    const box = $("cf-wallets"); box.textContent = "";
    cstatus("Choose your Sui wallet.");
    for (const w of list) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost"; b.textContent = w.name; b.style.marginRight = "8px";
      b.addEventListener("click", () => { box.textContent = ""; resolve(w); });
      box.appendChild(b);
    }
  });
}

async function connect() {
  if (wallet && account) return;
  const w = await pickWallet();
  const res = await w.features["standard:connect"].connect();
  const accs = (res && res.accounts) || w.accounts || [];
  const acc = accs.find((a) => (a.chains || []).includes("sui:mainnet")) || accs[0];
  if (!acc) throw new Error("The wallet did not share an account.");
  wallet = w; account = acc; showWallet();
  $("cf-recvto").textContent = account.address;
}

async function confirmSwap() {
  if (!last || busy) return;
  const btn = $("cf-confirm"); btn.disabled = true; busy = true;
  try {
    cstatus(account ? "" : "Connect your Sui wallet\u2026");
    await connect();
    cstatus("Checking the transaction\u2026");
    const sender = account.address;
    const tx = new Transaction();
    tx.setSender(sender);
    await agg.fastRouterSwap({ router: last.route, slippage: SLIPPAGE, txb: tx });
    await verifyTx(tx, sender, TOKENS[last.f][0]);
    cstatus("Approve the swap in your wallet\u2026");
    let digest = null;
    if (wallet.features["sui:signAndExecuteTransaction"]) {
      const res = await wallet.features["sui:signAndExecuteTransaction"].signAndExecuteTransaction({ transaction: tx, account, chain: "sui:mainnet" });
      digest = res && res.digest;
    } else {
      const res = await wallet.features["sui:signAndExecuteTransactionBlock"].signAndExecuteTransactionBlock({ transactionBlock: tx, account, chain: "sui:mainnet" });
      digest = res && res.digest;
    }
    closeModal();
    if (digest) {
      const el = $("sw-status"); el.className = "status"; el.textContent = "Swap submitted: ";
      const a = document.createElement("a"); a.href = "https://suiscan.xyz/mainnet/tx/" + encodeURIComponent(digest); a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = digest.slice(0, 10) + "\u2026";
      el.appendChild(a);
    } else status("Swap submitted.");
    last = null;
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    cstatus(/reject|declin|cancel/i.test(msg) ? "The request was declined in the wallet." : msg, true);
  } finally { busy = false; btn.disabled = false; }
}

$("sw-quote").addEventListener("click", getQuote);
$("cf-confirm").addEventListener("click", confirmSwap);
$("cf-back").addEventListener("click", closeModal);
$("sw-modal").addEventListener("click", (e) => { if (e.target === $("sw-modal")) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
