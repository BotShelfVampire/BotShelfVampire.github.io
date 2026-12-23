// SwapRoute Pay on Bitcoin: payment links, gift links and payment buttons paid in BTC.
// Non-custodial: the payer's own Bitcoin wallet signs one transaction with two payment outputs,
// 99.75% to the recipient and the 0.25% fee to the fixed fee address, plus change back to the payer.
// The page decodes the PSBT and checks every input and output before the wallet is asked to sign,
// and checks the signed transaction again before it is broadcast.
// The fee (0.25%) and its recipient are fixed here and never read from the URL.
import { btc, hex, base64 } from "./btc-sdk.bundle.js";

export const FEE_RECIPIENT = "bc1qundf3kjswctgmhz9k2tdggmu4xgx60hsjrxap4";
export const FEE_BPS = 25n;
const NET = btc.NETWORK;
if (typeof window !== "undefined") window.SR_BTC_ADDR = { ok: (a) => isBtcAddr(a), norm: (a) => normAddr(a) };
const MEMPOOL = "https://mempool.space/api";
export const DUST = 546n; // conservative dust limit for every output type
const MAX_INPUTS = 20;

export function split(total) { const fee = total * FEE_BPS / 10000n; return { fee, recv: total - fee }; }
export function toSats(v) {
  const s = String(v || "").trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [i, f = ""] = s.split(".");
  if (f.length > 8) return null;
  const n = BigInt(i) * 100000000n + BigInt((f + "00000000").slice(0, 8));
  return n > 0n ? n : null;
}
export function fmtB(s) { const n = BigInt(s); const w = n / 100000000n; const f = (n % 100000000n).toString().padStart(8, "0").replace(/0+$/, ""); return w.toString() + (f ? "." + f : "") + " BTC"; }
function addrScript(a) { return btc.OutScript.encode(btc.Address(NET).decode(a)); }
function scriptAddr(s) { try { return btc.Address(NET).encode(btc.OutScript.decode(s)); } catch { return null; } }
// Any standard mainnet address (1..., 3..., bc1q..., bc1p...).
export function isBtcAddr(a) {
  if (typeof a !== "string" || a.length < 26 || a.length > 90) return false;
  if (/^bc1/i.test(a) && a !== a.toLowerCase() && a !== a.toUpperCase()) return false;
  try { const s = addrScript(a); return s.length >= 22 && scriptAddr(s) !== null; } catch { return false; }
}
export function normAddr(a) { return /^bc1/i.test(a) ? a.toLowerCase() : a; }
// Payer wallet: native SegWit (bc1q..., 20-byte program), as on the Bitcoin swap page.
function payerOk(a) { try { return /^bc1q/.test(a) && addrScript(a).length === 22; } catch { return false; } }
// A payment amount is valid when the 0.25% fee and the recipient output are both at or above the dust limit.
export function amountOk(total) { if (!total || total <= 0n) return false; const s = split(total); return s.fee >= DUST && s.recv >= DUST; }
export const MIN_AMOUNT_TEXT = "0.002184";

async function j(u, opt) {
  const r = await fetch(u, opt);
  if (r.status === 429) throw new Error("The Bitcoin service is busy. Please try again in a minute.");
  const t = await r.text();
  let body = null; try { body = JSON.parse(t); } catch { body = t; }
  if (!r.ok) throw new Error("The Bitcoin service request failed.");
  return body;
}
async function feeRate() {
  const f = await j(MEMPOOL + "/v1/fees/recommended");
  let r = BigInt(Math.max(1, Math.ceil(Number(f.halfHourFee) || 1)));
  if (r > 100n) r = 100n;
  return r;
}
async function payerUtxos(addr) {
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
function outSize(script) { return 8 + 1 + script.length; }
function vsize(nin, outScripts, withChange, changeScript) {
  let outs = 0; for (const s of outScripts) outs += outSize(s);
  if (withChange) outs += outSize(changeScript);
  const base = 4 + 1 + nin * 41 + 1 + outs + 4;
  const total = base + 2 + nin * 108;
  return BigInt(Math.ceil((base * 3 + total) / 4)) + 2n; // small margin so the estimate is never below the real size
}

// Builds the payment PSBT from the payer's confirmed coins and checks it before it can be signed.
// data = { utxos, rate } can be supplied for tests; otherwise it is read from mempool.space.
export async function buildChecked(req, payer, data) {
  if (!payerOk(payer)) throw new Error("This page supports Bitcoin wallets with a native SegWit address (bc1q\u2026).");
  if (!isBtcAddr(req.to)) throw new Error("This payment link has an invalid recipient.");
  if (!amountOk(req.amt)) throw new Error("This amount is too small: the 0.25% fee or the recipient amount would be below the Bitcoin dust limit (minimum " + MIN_AMOUNT_TEXT + " BTC).");
  const recipient = normAddr(req.to);
  const s = split(req.amt);
  const payerScript = addrScript(payer);
  const utxos = ((data && data.utxos) || await payerUtxos(payer)).filter((u) => hex.encode(u.script) === hex.encode(payerScript)).sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0));
  const rate = (data && data.rate) || await feeRate();
  const outScripts = [addrScript(recipient), addrScript(FEE_RECIPIENT)];
  const sel = []; let sum = 0n; let minerFee = 0n;
  for (const u of utxos) {
    if (sel.length >= MAX_INPUTS) break;
    sel.push(u); sum += u.value;
    minerFee = vsize(sel.length, outScripts, true, payerScript) * rate;
    if (sum >= req.amt + minerFee) break;
  }
  if (sum < req.amt + minerFee) throw new Error("This wallet does not have enough confirmed BTC for this payment plus the network fee.");
  let change = sum - req.amt - minerFee;
  const withChange = change >= DUST;
  if (!withChange) { minerFee = sum - req.amt; change = 0n; } // tiny change is left to the miner fee

  const tx = new btc.Transaction({ version: 2 });
  for (const u of sel) tx.addInput({ txid: u.txid, index: u.vout, witnessUtxo: { script: u.script, amount: u.value }, sequence: 0xfffffffd });
  tx.addOutputAddress(recipient, s.recv, NET);
  tx.addOutputAddress(FEE_RECIPIENT, s.fee, NET);
  if (withChange) tx.addOutputAddress(payer, change, NET);
  const psbt = tx.toPSBT();
  const ctx = { allowed: new Map(utxos.map((u) => [u.txid + ":" + u.vout, u])), payerScript, payer, recipient, recv: s.recv, fee: s.fee, amt: req.amt, rate };
  const checked = checkPsbt(psbt, ctx);
  ctx.unsigned = checked.unsigned;
  return { psbt, ctx, checked, minerFee: checked.minerFee, change };
}

// Drain guard: decode and check every input and output of the PSBT.
export function checkPsbt(psbtBytes, ctx) {
  const t = btc.Transaction.fromPSBT(psbtBytes, { allowUnknownOutputs: true });
  if (t.version !== 2) throw new Error("The transaction version is unexpected, so the payment was stopped.");
  if (t.inputsLength < 1 || t.inputsLength > MAX_INPUTS) throw new Error("The transaction has an unexpected number of inputs, so the payment was stopped.");
  let inSum = 0n;
  const seen = new Set();
  for (let i = 0; i < t.inputsLength; i++) {
    const inp = t.getInput(i);
    const key = hex.encode(inp.txid) + ":" + inp.index;
    const u = ctx.allowed.get(key);
    if (!u || seen.has(key)) throw new Error("The transaction spends an input that is not from this wallet, so the payment was stopped.");
    seen.add(key);
    if (!inp.witnessUtxo || hex.encode(inp.witnessUtxo.script) !== hex.encode(ctx.payerScript) || inp.witnessUtxo.amount !== u.value) throw new Error("The transaction spends an input that is not from this wallet, so the payment was stopped.");
    if (inp.sighashType !== undefined && inp.sighashType !== 1) throw new Error("The transaction asks for an unexpected signature type, so the payment was stopped.");
    if (inp.redeemScript || inp.tapInternalKey) throw new Error("The transaction has unexpected input data, so the payment was stopped.");
    inSum += inp.witnessUtxo.amount;
  }
  const n = t.outputsLength;
  if (n !== 2 && n !== 3) throw new Error("The transaction has unexpected outputs, so the payment was stopped.");
  const o = []; for (let i = 0; i < n; i++) o.push(t.getOutput(i));
  if (hex.encode(o[0].script) !== hex.encode(addrScript(ctx.recipient)) || o[0].amount !== ctx.recv) throw new Error("The recipient output does not match the payment link, so the payment was stopped.");
  if (hex.encode(o[1].script) !== hex.encode(addrScript(FEE_RECIPIENT)) || o[1].amount !== ctx.fee) throw new Error("The fee output does not match, so the payment was stopped.");
  if (ctx.fee !== (ctx.amt * FEE_BPS) / 10000n || ctx.recv + ctx.fee !== ctx.amt) throw new Error("The fee is not 0.25%, so the payment was stopped.");
  if (o[0].amount < DUST || o[1].amount < DUST) throw new Error("An output is below the Bitcoin dust limit, so the payment was stopped.");
  if (n === 3) {
    if (hex.encode(o[2].script) !== hex.encode(ctx.payerScript)) throw new Error("The change does not return to this wallet, so the payment was stopped.");
    if (o[2].amount < DUST) throw new Error("The change output is below the dust limit, so the payment was stopped.");
  }
  let outSum = 0n; for (const x of o) outSum += x.amount;
  const minerFee = inSum - outSum;
  if (minerFee <= 0n) throw new Error("The amounts do not add up, so the payment was stopped.");
  // Without a change output the leftover below the dust limit is added to the miner fee.
  const maxMiner = ctx.amt / 20n + 5000n + (n === 2 ? DUST : 0n);
  if (minerFee > maxMiner) throw new Error("The network fee is unexpectedly high, so the payment was stopped.");
  return { inputs: t.inputsLength, outputs: n, minerFee, change: n === 3 ? o[2].amount : 0n, unsigned: hex.encode(t.unsignedTx), outputsDecoded: o.map((x) => ({ address: scriptAddr(x.script), sats: x.amount.toString() })) };
}

export function finalizeChecked(signedHexOrB64, ctx) {
  let bytes;
  if (/^[0-9a-fA-F]+$/.test(signedHexOrB64)) bytes = hex.decode(signedHexOrB64); else bytes = base64.decode(signedHexOrB64);
  let t;
  try { t = btc.Transaction.fromPSBT(bytes, { allowUnknownOutputs: true }); }
  catch (e) { t = btc.Transaction.fromRaw(bytes, { allowUnknownOutputs: true }); }
  if (hex.encode(t.unsignedTx) !== ctx.unsigned) throw new Error("The signed transaction differs from the checked one. Nothing was sent.");
  checkPsbt(t.toPSBT(), ctx);
  try { t.finalize(); } catch (e) { /* wallet may have finalized already */ }
  const raw = t.extract();
  const back = btc.Transaction.fromRaw(raw, { allowUnknownOutputs: true });
  if (hex.encode(back.unsignedTx) !== ctx.unsigned) throw new Error("The signed transaction differs from the checked one. Nothing was sent.");
  return raw;
}

// ---------------- checkout UI ----------------
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  if (qs.get("chain") === "bitcoin" && qs.has("to")) initCheckout();

  function detectWallet() {
    if (window.unisat && typeof window.unisat.signPsbt === "function") return { kind: "unisat", p: window.unisat };
    if (window.LeatherProvider && typeof window.LeatherProvider.request === "function") return { kind: "leather", p: window.LeatherProvider };
    return null;
  }

  function initCheckout() {
    const pstatus = (m, err) => { const el = $("p-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const cfstatus = (m, err) => { const el = $("cf-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const short = (x) => x ? x.slice(0, 8) + "\u2026" + x.slice(-6) : "";
    let req = null, wallet = null, busy = false, done = false;
    const label = (qs.get("label") || "").slice(0, 60);
    const to = normAddr((qs.get("to") || "").trim()), tk = qs.get("token") || "";
    if (!isBtcAddr(to) || tk !== "BTC") { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    const any = qs.get("amount") === "any";
    const amt = any ? null : toSats(qs.get("amount"));
    if (!any && !amountOk(amt)) { pstatus("This payment link has an invalid amount. Bitcoin payments need at least " + MIN_AMOUNT_TEXT + " BTC so that the 0.25% fee is above the dust limit.", true); $("p-pay").disabled = true; return; }
    req = { to, amt, any };
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
    $("p-chain").textContent = "Bitcoin";
    $("p-to").textContent = req.to;
    const show = () => {
      if (!req.amt) { $("p-amt").textContent = "BTC"; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-pay").disabled = true; return; }
      const s = split(req.amt);
      $("p-amt").textContent = fmtB(req.amt);
      $("p-recv").textContent = fmtB(s.recv);
      $("p-fee").textContent = fmtB(s.fee);
      $("p-pay").disabled = done || !amountOk(req.amt);
    };
    if (any) {
      $("p-any").hidden = false;
      $("p-any-amt").addEventListener("input", () => {
        if (done) return;
        const x = toSats($("p-any-amt").value);
        req.amt = x;
        show();
        if (x && !amountOk(x)) pstatus("Enter at least " + MIN_AMOUNT_TEXT + " BTC.", true); else pstatus("");
      });
    }
    show();
    if ($("p-leftover")) $("p-leftover").hidden = true;

    $("p-pay").addEventListener("click", () => {
      if (!req.amt) return pstatus("Enter the amount you want to pay.", true);
      if (!amountOk(req.amt)) return pstatus("Enter at least " + MIN_AMOUNT_TEXT + " BTC.", true);
      const s = split(req.amt);
      $("cf-pay").textContent = fmtB(req.amt);
      $("cf-chain").textContent = "Bitcoin";
      $("cf-to").textContent = req.to;
      $("cf-recv").textContent = fmtB(s.recv);
      $("cf-fee").textContent = fmtB(s.fee);
      $("cf-feeto").textContent = FEE_RECIPIENT;
      cfstatus(""); $("p-modal").hidden = false;
    });
    $("cf-back").addEventListener("click", () => { $("p-modal").hidden = true; });

    async function connect() {
      if (wallet && wallet.address) return wallet.address;
      const w = detectWallet();
      if (!w) throw new Error("No Bitcoin wallet found in this browser. Install UniSat or Leather to pay.");
      cfstatus("Connect your Bitcoin wallet\u2026");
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
      if (!payerOk(addr)) throw new Error("This page supports Bitcoin wallets with a native SegWit address (bc1q\u2026).");
      wallet = { ...w, address: addr };
      $("p-wallet").textContent = short(addr);
      return addr;
    }
    async function signPsbt(psbtBytes) {
      const h = hex.encode(psbtBytes);
      if (wallet.kind === "unisat") {
        const signed = await wallet.p.signPsbt(h, { autoFinalized: true, toSignInputs: Array.from({ length: btc.Transaction.fromPSBT(psbtBytes).inputsLength }, (_, i) => ({ index: i, address: wallet.address, sighashTypes: [1] })) });
        return typeof signed === "string" ? signed : signed.psbt;
      }
      const r = await wallet.p.request("signPsbt", { hex: h, allowedSighash: [1], network: "mainnet", broadcast: false });
      if (!r || r.result === undefined) throw new Error("The request was declined in the wallet.");
      return r.result.hex;
    }
    function showReceipt(payer, txid, b) {
      const box = $("p-receipt"); if (!box) return;
      const s = split(req.amt);
      const lines = [
        ["Status", "Broadcast to the Bitcoin network (waiting for confirmation)"],
        ["Amount paid", fmtB(req.amt)],
        ["Recipient received", fmtB(s.recv)],
        ["Fee (0.25%)", fmtB(s.fee)],
        ["Network fee", fmtB(b.minerFee)],
        ["Network", "Bitcoin"],
        ["Recipient", req.to],
        ["Paid from", payer],
      ];
      if (label) lines.push(["Label", label]);
      lines.push(["Time", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"]);
      box.textContent = "";
      const h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
      const det = document.createElement("div"); det.className = "cdetails";
      for (const [k, v] of lines) { const row = document.createElement("div"); row.className = "crow"; const a = document.createElement("span"); a.textContent = k; const c = document.createElement("span"); c.className = "mono"; c.textContent = v; row.appendChild(a); row.appendChild(c); det.appendChild(row); }
      const link = document.createElement("a"); link.href = "https://mempool.space/tx/" + encodeURIComponent(txid); link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "View transaction: " + txid;
      det.appendChild(link);
      box.appendChild(det);
      box.hidden = false;
      const st = det.querySelectorAll(".crow span")[1];
      const poll = async (n) => {
        try {
          const tx = await j(MEMPOOL + "/tx/" + txid);
          if (tx && tx.status && tx.status.confirmed) { st.textContent = "Confirmed on Bitcoin"; return; }
        } catch (e) {}
        if (n < 40) setTimeout(() => poll(n + 1), 30000);
      };
      setTimeout(() => poll(0), 15000);
    }

    $("cf-confirm").addEventListener("click", async () => {
      if (!req || !req.amt || busy || done) return;
      const btn = $("cf-confirm"); btn.disabled = true; busy = true;
      try {
        const payer = await connect();
        cfstatus("Preparing the transaction and checking it\u2026");
        const b = await buildChecked(req, payer);
        checkPsbt(b.psbt, b.ctx); // decode and check again right before signing
        cfstatus("Approve the payment in your wallet. Network fee about " + fmtB(b.minerFee) + ".");
        const signed = await signPsbt(b.psbt);
        const raw = finalizeChecked(signed, b.ctx);
        cfstatus("Sending the payment\u2026");
        const txid = String(await j(MEMPOOL + "/tx", { method: "POST", body: hex.encode(raw) })).trim();
        if (!/^[0-9a-f]{64}$/.test(txid)) throw new Error("The Bitcoin network did not accept the transaction.");
        done = true; $("p-modal").hidden = true;
        const el = $("p-status"); el.className = "status"; el.textContent = "Payment sent. Transaction: " + txid;
        $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
        showReceipt(payer, txid, b);
      } catch (e) {
        const m = e && e.message ? e.message : String(e);
        cfstatus(/reject|declin|cancel|closed|denied/i.test(m) ? "The request was declined in the wallet." : m.slice(0, 240), true);
      } finally { busy = false; btn.disabled = false; }
    });
  }
}
