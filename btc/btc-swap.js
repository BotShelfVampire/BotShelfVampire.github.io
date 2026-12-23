// SwapRoute BTC swap page: BTC -> LTC, SOL, AVAX, BNB, ETH (Base), TRX or USDT (TRON) through THORChain.
// Non-custodial: the user's own Bitcoin wallet signs one transaction that pays 99.75% of the entered BTC to the
// THORChain vault (with the swap memo), pays one plain output of 0.25% to the fixed fee recipient, and returns the
// change to the user. The page decodes the PSBT and checks every input and output before the wallet is asked to sign,
// and checks the signed transaction again before it is broadcast.
// The fee (0.25%) and its recipient are fixed here and never read from the URL, cookies or storage.
import { btc, hex, base64 } from "./btc-sdk.bundle.js";

const FEE_RECIPIENT = "bc1qundf3kjswctgmhz9k2tdggmu4xgx60hsjrxap4";
const FEE_BPS = 25n; // 0.25%
const NET = btc.NETWORK;
const THOR = "https://gateway.liquify.com/chain/thorchain_api/thorchain";
const MEMPOOL = "https://mempool.space/api";
const DUST_CHANGE = 546n;
const MIN_FEE_OUT = 546n;

const $ = (id) => document.getElementById(id);
const status = (t, bad) => { $("sw-status").textContent = t; $("sw-status").classList.toggle("bad", !!bad); };
const cstatus = (t, bad) => { $("cf-status").textContent = t; $("cf-status").classList.toggle("bad", !!bad); };
const short = (a) => a.slice(0, 8) + "\u2026" + a.slice(-6);
const fmtB = (s) => { const n = BigInt(s); const w = n / 100000000n; const f = (n % 100000000n).toString().padStart(8, "0").replace(/0+$/, ""); return w.toString() + (f ? "." + f : "") + " BTC"; };
const fmtL = (s) => { const n = BigInt(s); const w = n / 100000000n; const f = (n % 100000000n).toString().padStart(8, "0").slice(0, 6).replace(/0+$/, ""); return w.toString() + (f ? "." + f : "") + " LTC"; };

function toSats(v) {
  v = String(v || "").trim();
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const [i, f = ""] = v.split(".");
  if (f.length > 8) return null;
  return BigInt(i) * 100000000n + BigInt((f + "00000000").slice(0, 8));
}

function addrScript(a) { return btc.OutScript.encode(btc.Address(NET).decode(a)); }
function scriptAddr(s) { try { return btc.Address(NET).encode(btc.OutScript.decode(s)); } catch { return null; } }
function ltcOk(a) {
  if (!/^ltc1[02-9ac-hj-np-z]{6,87}$/.test(a)) return false;
  try {
    const d = a.startsWith("ltc1p") ? null : null;
    // decode bech32 by reusing the script decoder through a temporary mapping is not possible; check charset and length via checksum libs in bundle
    return bech32Check(a);
  } catch { return false; }
}
import { bech32, bech32m } from "./btc-sdk.bundle.js";
function bech32Check(a) {
  for (const lib of [bech32, bech32m]) {
    try { const r = lib.decode(a, 90); if (r.prefix !== "ltc") continue; const prog = lib.fromWords(r.words.slice(1)); const ver = r.words[0]; if (ver === 0 && (prog.length === 20 || prog.length === 32) && lib === bech32) return true; if (ver === 1 && prog.length === 32 && lib === bech32m) return true; } catch {}
  }
  return false;
}
// Destination assets. codes are the asset identifiers THORChain accepts in the memo.
const DESTS = {
  LTC: { asset: "LTC.LTC", codes: ["l", "ltc"], sym: "LTC", chain: "LTC", label: "Litecoin", check: (a) => ltcOk(a), hint: "a Litecoin address that starts with ltc1" },
  SOL: { asset: "SOL.SOL", codes: ["o", "sol"], sym: "SOL", chain: "SOL", label: "Solana", check: (a) => b58Len(a) === 32, hint: "a Solana address" },
  AVAX: { asset: "AVAX.AVAX", codes: ["a", "avax"], sym: "AVAX", chain: "AVAX", label: "Avalanche", check: (a) => evmOk(a), hint: "an Avalanche C-Chain address that starts with 0x" },
  BNB: { asset: "BSC.BNB", codes: ["s", "bsc"], sym: "BNB", chain: "BSC", label: "BNB Chain", check: (a) => evmOk(a), hint: "a BNB Chain address that starts with 0x" },
  ETHBASE: { asset: "BASE.ETH", codes: ["f", "base"], sym: "ETH", chain: "BASE", label: "Base", check: (a) => evmOk(a), hint: "a Base address that starts with 0x" },
  TRX: { asset: "TRON.TRX", codes: ["tr", "tron"], sym: "TRX", chain: "TRON", label: "TRON", check: (a) => tronOk(a), hint: "a TRON address that starts with T" },
  USDTTRON: { asset: "TRON.USDT-TR7NHQJEKQXGTCI8Q8ZY4PL8OTSZGJLJ6T", codes: ["tron.usdt", "usdt-tr7nhqjekqxgtci8q8zy4pl8otszgjlj6t"], sym: "USDT", chain: "TRON", label: "TRON", check: (a) => tronOk(a), hint: "a TRON address that starts with T" },
};
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58Decode(a) {
  if (!a || a.length > 90) return null;
  let n = 0n;
  for (const c of a) { const i = B58.indexOf(c); if (i < 0) return null; n = n * 58n + BigInt(i); }
  let h = n.toString(16); if (h.length % 2) h = "0" + h;
  let bytes = h === "00" ? [] : Array.from(h.match(/../g) || []).map((x) => parseInt(x, 16));
  for (const c of a) { if (c === "1") bytes.unshift(0); else break; }
  return bytes;
}
function b58Len(a) { const b = b58Decode(a); return b ? b.length : -1; }
async function sha256(bytes) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes))); }
async function tronOk(a) {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return false;
  const b = b58Decode(a);
  if (!b || b.length !== 25 || b[0] !== 0x41) return false;
  const h = await sha256(await sha256(b.slice(0, 21)));
  return h.slice(0, 4).every((x, i) => x === b[21 + i]);
}
function evmOk(a) { return /^0x[0-9a-fA-F]{40}$/.test(a) && !/^0x0{40}$/.test(a); }
function destChoice() { const el = $("sw-to"); const k = el && DESTS[el.value] ? el.value : "LTC"; return DESTS[k]; }
function fmtOut(raw, sym) { const n = BigInt(raw); const w = n / 100000000n; const f = (n % 100000000n).toString().padStart(8, "0").slice(0, 6).replace(/0+$/, ""); return w.toString() + (f ? "." + f : "") + " " + sym; }

function userOk(a) {
  try { const s = addrScript(a); return a.startsWith("bc1q") && s.length === 22; } catch { return false; }
}

async function j(u, opt) {
  const r = await fetch(u, opt);
  if (r.status === 429) throw new Error("The service is busy. Please try again in a minute.");
  const t = await r.text();
  let body = null; try { body = JSON.parse(t); } catch { body = t; }
  if (!r.ok) { const m = body && body.message ? body.message : ""; throw new Error(m ? "No route: " + m : "The request failed."); }
  return body;
}

let last = null, busy = false, wallet = null;

async function plan(amount, dest, d = destChoice()) {
  if (!(await d.check(dest))) throw new Error("Enter " + d.hint + ".");
  const inbs = await j(THOR + "/inbound_addresses");
  const inb = inbs.find((x) => x.chain === "BTC");
  if (!inb || inb.halted || inb.global_trading_paused || inb.chain_trading_paused) throw new Error("Bitcoin swaps through THORChain are paused right now.");
  const outb = inbs.find((x) => x.chain === d.chain);
  if (!outb || outb.halted || outb.chain_trading_paused) throw new Error(d.label + " payouts from THORChain are paused right now.");
  if (!/^bc1q[02-9ac-hj-np-z]{38}$/.test(inb.address)) throw new Error("The THORChain vault address is not supported.");
  const fee = (amount * FEE_BPS) / 10000n;
  const swapIn = amount - fee;
  if (fee < MIN_FEE_OUT || swapIn <= 0n) throw new Error("Enter a larger amount.");
  const q = await j(THOR + "/quote/swap?from_asset=BTC.BTC&to_asset=" + encodeURIComponent(d.asset) + "&amount=" + swapIn + "&destination=" + encodeURIComponent(dest));
  if (q.inbound_address !== inb.address) throw new Error("The quote uses an unexpected vault address.");
  const memo = String(q.memo || "");
  const parts = memo.split(":");
  const sameDest = parts[2] !== undefined && (dest.startsWith("0x") ? parts[2].toLowerCase() === dest.toLowerCase() : parts[2] === dest);
  const okMemo = (parts[0] === "=" || parts[0] === "s") && d.codes.includes(String(parts[1] || "").toLowerCase()) && sameDest && parts.length <= 6 && memo.length <= 80 && parts.slice(3).every((x) => /^[0-9/]*$/.test(x));
  if (!okMemo) throw new Error("The swap memo does not match the receiving address.");
  if (BigInt(swapIn) < BigInt(q.dust_threshold || 1000)) throw new Error("Enter a larger amount.");
  if (q.recommended_min_amount_in && swapIn < BigInt(q.recommended_min_amount_in)) throw new Error("Enter a larger amount.");
  const fr = await j(MEMPOOL + "/v1/fees/recommended");
  const rate = BigInt(Math.max(1, Math.ceil(Number(fr.halfHourFee) || 1), Math.ceil(Number(inb.gas_rate) || 1)));
  return { amount, fee, swapIn, dest, memo, vault: inb.address, rate, q, d };
}

function vsize(nin, noutWithChange, memoLen) {
  const outs = 31 + 31 + 11 + memoLen + (noutWithChange ? 31 : 0);
  const base = 4 + 1 + nin * 41 + 1 + outs + 4;
  const total = base + 2 + nin * 108;
  return BigInt(Math.ceil((base * 3 + total) / 4));
}

async function userUtxos(addr) {
  const list = await j(MEMPOOL + "/address/" + addr + "/utxo");
  const out = [];
  for (const u of list) {
    if (!u.status || !u.status.confirmed) continue;
    const tx = await j(MEMPOOL + "/tx/" + u.txid);
    const o = tx.vout[u.vout];
    if (!o || o.scriptpubkey_address !== addr) continue;
    out.push({ txid: u.txid, vout: u.vout, value: BigInt(u.value), script: hex.decode(o.scriptpubkey) });
  }
  return out;
}

async function buildChecked(p, user) {
  if (!userOk(user)) throw new Error("This page supports native SegWit Bitcoin addresses (bc1q\u2026).");
  if (user === FEE_RECIPIENT) throw new Error("This wallet cannot use this page.");
  const userScript = addrScript(user);
  const utxos = (await userUtxos(user)).filter((u) => hex.encode(u.script) === hex.encode(userScript)).sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0));
  const memoLen = new TextEncoder().encode(p.memo).length;
  const sel = []; let sum = 0n; let minerFee = 0n;
  for (const u of utxos) {
    sel.push(u); sum += BigInt(u.value);
    minerFee = vsize(sel.length, true, memoLen) * p.rate;
    if (sum >= p.amount + minerFee) break;
  }
  if (sum < p.amount + minerFee) throw new Error("This wallet does not have enough confirmed BTC for this amount plus the network fee.");
  let change = sum - p.amount - minerFee;
  const withChange = change >= DUST_CHANGE;
  if (!withChange) minerFee = sum - p.amount; // tiny change is left to the miner fee

  const tx = new btc.Transaction({ version: 2, allowUnknownOutputs: true });
  for (const u of sel) tx.addInput({ txid: u.txid, index: u.vout, witnessUtxo: { script: u.script, amount: u.value }, sequence: 0xfffffffd });
  tx.addOutputAddress(p.vault, p.swapIn, NET);
  tx.addOutputAddress(FEE_RECIPIENT, p.fee, NET);
  if (withChange) tx.addOutputAddress(user, change, NET);
  tx.addOutput({ script: btc.Script.encode(["RETURN", new TextEncoder().encode(p.memo)]), amount: 0n });
  const psbt = tx.toPSBT();
  const ctx = { allowed: new Map(utxos.map((u) => [u.txid + ":" + u.vout, u])), userScript, user, vault: p.vault, swapIn: p.swapIn, fee: p.fee, amount: p.amount, memo: p.memo, rate: p.rate };
  const checked = checkPsbt(psbt, ctx);
  return { psbt, ctx, checked, minerFee: checked.minerFee, change: withChange ? change : 0n };
}

// Drain guard: decode and check every input and output.
function checkPsbt(psbtBytes, ctx) {
  const t = btc.Transaction.fromPSBT(psbtBytes, { allowUnknownOutputs: true });
  if (t.inputsLength < 1 || t.inputsLength > 20) throw new Error("The transaction has an unexpected number of inputs.");
  let inSum = 0n;
  const seen = new Set();
  for (let i = 0; i < t.inputsLength; i++) {
    const inp = t.getInput(i);
    const key = hex.encode(inp.txid) + ":" + inp.index;
    const u = ctx.allowed.get(key);
    if (!u || seen.has(key)) throw new Error("The transaction spends an input that is not from this wallet.");
    seen.add(key);
    if (!inp.witnessUtxo || hex.encode(inp.witnessUtxo.script) !== hex.encode(ctx.userScript) || inp.witnessUtxo.amount !== u.value) throw new Error("The transaction spends an input that is not from this wallet.");
    if (inp.sighashType !== undefined && inp.sighashType !== 1) throw new Error("The transaction asks for an unexpected signature type.");
    inSum += inp.witnessUtxo.amount;
  }
  const n = t.outputsLength;
  if (n !== 3 && n !== 4) throw new Error("The transaction has unexpected outputs.");
  const o = []; for (let i = 0; i < n; i++) o.push(t.getOutput(i));
  if (scriptAddr(o[0].script) !== ctx.vault || o[0].amount !== ctx.swapIn) throw new Error("The swap output does not match.");
  if (scriptAddr(o[1].script) !== FEE_RECIPIENT || o[1].amount !== ctx.fee) throw new Error("The fee output does not match.");
  if (ctx.fee !== (ctx.amount * FEE_BPS) / 10000n || ctx.swapIn + ctx.fee !== ctx.amount) throw new Error("The fee is not 0.25%.");
  if (n === 4 && (scriptAddr(o[2].script) !== ctx.user || o[2].amount < DUST_CHANGE)) throw new Error("The change does not return to this wallet.");
  const lastOut = o[n - 1];
  const want = btc.Script.encode(["RETURN", new TextEncoder().encode(ctx.memo)]);
  if (hex.encode(lastOut.script) !== hex.encode(want) || lastOut.amount !== 0n) throw new Error("The swap memo does not match.");
  let outSum = 0n; for (const x of o) outSum += x.amount;
  const minerFee = inSum - outSum;
  if (minerFee < 0n) throw new Error("The amounts do not add up.");
  if (n === 3 && minerFee > ctx.amount / 100n + 2000n) throw new Error("The network fee is unexpectedly high.");
  return { inputs: t.inputsLength, outputs: n, minerFee, unsigned: hex.encode(t.unsignedTx) };
}

function detectWallet() {
  if (window.unisat && typeof window.unisat.signPsbt === "function") return { kind: "unisat", p: window.unisat };
  if (window.LeatherProvider && typeof window.LeatherProvider.request === "function") return { kind: "leather", p: window.LeatherProvider };
  return null;
}

async function connect() {
  if (wallet && wallet.address) return wallet.address;
  const w = detectWallet();
  if (!w) throw new Error("No Bitcoin wallet found in this browser. Install UniSat or Leather to swap.");
  cstatus("Connect your Bitcoin wallet\u2026");
  let addr = null;
  if (w.kind === "unisat") {
    const acc = await w.p.requestAccounts();
    addr = acc && acc[0];
  } else {
    const r = await w.p.request("getAddresses");
    const list = (r && r.result && r.result.addresses) || [];
    const pick = list.find((a) => a.type === "p2wpkh" || a.addressType === "p2wpkh") || list.find((a) => /^bc1q/.test(a.address));
    addr = pick && pick.address;
  }
  if (!addr) throw new Error("The wallet did not share an address.");
  if (!userOk(addr)) throw new Error("This page supports native SegWit Bitcoin addresses (bc1q\u2026).");
  wallet = { ...w, address: addr };
  $("sw-wallet").textContent = short(addr);
  return addr;
}

async function signPsbt(psbtBytes) {
  const h = hex.encode(psbtBytes);
  if (wallet.kind === "unisat") {
    const signed = await wallet.p.signPsbt(h, { autoFinalized: true, toSignInputs: Array.from({ length: btc.Transaction.fromPSBT(psbtBytes, { allowUnknownOutputs: true }).inputsLength }, (_, i) => ({ index: i, address: wallet.address, sighashTypes: [1] })) });
    return typeof signed === "string" ? signed : signed.psbt;
  }
  const r = await wallet.p.request("signPsbt", { hex: h, allowedSighash: [1], network: "mainnet", broadcast: false });
  if (!r || r.result === undefined) throw new Error("The request was declined in the wallet.");
  return r.result.hex;
}

async function finalizeToRaw(signedHexOrB64, ctx) {
  let bytes;
  if (/^[0-9a-fA-F]+$/.test(signedHexOrB64)) bytes = hex.decode(signedHexOrB64); else bytes = base64.decode(signedHexOrB64);
  const t = btc.Transaction.fromPSBT(bytes, { allowUnknownOutputs: true });
  // The signed transaction must be the one that was checked.
  if (hex.encode(t.unsignedTx) !== ctx.unsigned) throw new Error("The signed transaction differs from the checked one. Nothing was sent.");
  try { t.finalize(); } catch (e) { /* wallet may have finalized already */ }
  return t.extract();
}

function openModal() {
  const p = last;
  $("cf-pay").textContent = fmtB(p.amount);
  $("cf-recv").textContent = fmtOut(p.q.expected_amount_out, p.d.sym);
  $("cf-min").textContent = p.q.recommended_min_amount_in ? "Set by THORChain for this route" : "-";
  $("cf-route").textContent = "THORChain (BTC \u2192 " + p.d.sym + (p.d.sym === "USDT" || p.d.sym === "ETH" ? " on " + p.d.label : "") + ")";
  $("cf-dest").textContent = p.dest;
  $("cf-fee").textContent = fmtB(p.fee) + " (taken from the BTC you pay)";
  $("cf-feeto").textContent = FEE_RECIPIENT;
  cstatus("");
  $("sw-modal").hidden = false;
  $("cf-confirm").focus();
}
function closeModal() { $("sw-modal").hidden = true; }

async function getQuote() {
  if (busy) return;
  const amount = toSats($("sw-amt").value);
  const dest = $("sw-dest").value.trim();
  if (!amount) { status("Enter an amount in BTC.", true); return; }
  busy = true; status("Getting a quote\u2026");
  try {
    last = await plan(amount, dest, destChoice());
    $("sw-preview").textContent = fmtOut(last.q.expected_amount_out, last.d.sym);
    status("");
    openModal();
  } catch (e) {
    last = null; $("sw-preview").textContent = "-";
    status(e && e.message ? e.message : "The quote failed.", true);
  } finally { busy = false; }
}

async function confirmSwap() {
  if (!last || busy) return;
  const btn = $("cf-confirm"); btn.disabled = true; busy = true;
  try {
    const user = await connect();
    cstatus("Preparing the transaction for your wallet\u2026");
    const p = await plan(last.amount, last.dest, last.d);
    const b = await buildChecked(p, user);
    b.ctx.unsigned = b.checked.unsigned;
    last = p;
    $("cf-recv").textContent = fmtOut(p.q.expected_amount_out, p.d.sym);
    $("cf-miner").textContent = fmtB(b.minerFee);
    cstatus("Approve the swap in your wallet\u2026");
    const signed = await signPsbt(b.psbt);
    const raw = await finalizeToRaw(signed, b.ctx);
    cstatus("Sending the swap\u2026");
    const txid = await j(MEMPOOL + "/tx", { method: "POST", body: hex.encode(raw) });
    closeModal();
    status("Swap sent. Transaction: " + txid);
    last = null;
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    cstatus(/reject|declin|cancel|closed|denied/i.test(msg) ? "The request was declined in the wallet." : msg, true);
  } finally { busy = false; btn.disabled = false; }
}

$("sw-quote").addEventListener("click", getQuote);
$("cf-confirm").addEventListener("click", confirmSwap);
$("cf-back").addEventListener("click", closeModal);
$("sw-modal").addEventListener("click", (e) => { if (e.target === $("sw-modal")) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

function syncDest() {
  const d = destChoice();
  $("sw-dest-label").textContent = "Your " + d.label + " receiving address";
  $("sw-dest").placeholder = d.sym === "LTC" ? "ltc1..." : d.sym === "SOL" ? "Solana address" : d.chain === "TRON" ? "T..." : "0x...";
  $("sw-title").textContent = "Swap BTC to " + d.sym;
  $("sw-preview").textContent = "-";
  status("");
}
if ($("sw-to")) { $("sw-to").addEventListener("change", syncDest); syncDest(); }
