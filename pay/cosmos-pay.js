// SwapRoute Pay on Cosmos Hub: payment links, gift links and payment buttons paid in ATOM.
// Non-custodial: the payer's own Cosmos wallet signs one transaction with two plain bank sends:
// 99.75% of the ATOM to the recipient and the 0.25% fee to the fixed fee address.
// The exact bytes that will be signed are decoded and checked before the wallet is asked to sign,
// and the bytes returned by the wallet are compared with them before anything is broadcast.
// The fee (0.25%) and its recipient are fixed here and never read from the URL.
import { MsgSend, TxBody, AuthInfo, TxRaw, PubKey } from "./cosmos-sdk.bundle.js";

export const FEE_RECIPIENT = "cosmos156ga4ygep3tsle8kd3rezk7r8r0uzpma3tpt3u";
export const FEE_BPS = 25n;
const CHAIN = "cosmoshub-4";
const REST = "https://cosmos-rest.publicnode.com";
const GAS_PRICE = 0.025; // uatom per gas unit
const DEC = 6;

export function split(total) { const fee = total * FEE_BPS / 10000n; return { fee, recv: total - fee }; }
export function toBase(v) {
  const s = String(v || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const [i, f = ""] = s.split(".");
  if (f.length > DEC) return null;
  const n = BigInt(i || "0") * 10n ** BigInt(DEC) + BigInt((f + "0".repeat(DEC)).slice(0, DEC) || "0");
  return n > 0n ? n : null;
}
export function fmt(n) { n = BigInt(n); const b = 10n ** BigInt(DEC); const f = (n % b).toString().padStart(DEC, "0").replace(/0+$/, ""); return (n / b).toString() + (f ? "." + f : "") + " ATOM"; }
function b64(bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
function unb64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function eq(a, b) { return a.length === b.length && a.every((x, i) => x === b[i]); }

// ---------- bech32 (same check as the Cosmos swap page) ----------
const CS = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(v) { const g = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]; let chk = 1; for (const x of v) { const b = chk >>> 25; chk = ((chk & 0x1ffffff) << 5) ^ x; for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= g[i]; } return chk >>> 0; }
function hrpExpand(h) { const a = []; for (const c of h) a.push(c.charCodeAt(0) >> 5); a.push(0); for (const c of h) a.push(c.charCodeAt(0) & 31); return a; }
function convertbits(data, f, t, pad) { let acc = 0, bits = 0; const out = []; const maxv = (1 << t) - 1; for (const v of data) { if (v < 0 || v >> f) return null; acc = (acc << f) | v; bits += f; while (bits >= t) { bits -= t; out.push((acc >> bits) & maxv); } } if (pad) { if (bits) out.push((acc << (t - bits)) & maxv); } else if (bits >= f || ((acc << (t - bits)) & maxv)) return null; return out; }
function bech32Decode(addr) {
  if (typeof addr !== "string" || addr !== addr.toLowerCase() || addr.length > 90) return null;
  const p = addr.lastIndexOf("1"); if (p < 1 || p + 7 > addr.length) return null;
  const hrp = addr.slice(0, p); const data = [];
  for (const c of addr.slice(p + 1)) { const i = CS.indexOf(c); if (i < 0) return null; data.push(i); }
  if (polymod(hrpExpand(hrp).concat(data)) !== 1) return null;
  const bytes = convertbits(data.slice(0, -6), 5, 8, false);
  return bytes ? { hrp, bytes: Uint8Array.from(bytes) } : null;
}
// Cosmos Hub account address: cosmos1 + 38 chars, 20-byte payload.
export function isCosmosAddr(a) { const d = bech32Decode(a); return !!d && d.hrp === "cosmos" && d.bytes.length === 20 && d.bytes.some((x) => x !== 0); }

async function getJson(url, opts) {
  const r = await fetch(url, opts);
  if (r.status === 429) throw new Error("The Cosmos Hub service is busy. Please try again in a minute.");
  let j = null; try { j = await r.json(); } catch (_) {}
  return { ok: r.ok, status: r.status, j };
}
async function accountInfo(user) {
  const rr = await getJson(REST + "/cosmos/auth/v1beta1/accounts/" + user);
  const a = rr.j && rr.j.account;
  if (!rr.ok || !a) throw new Error("Your Cosmos Hub account was not found on chain. It needs a balance before it can pay.");
  const base = a.base_account || a;
  // An account that has never sent a transaction has no public key on chain yet; the wallet key is used then.
  if (base.pub_key && base.pub_key["@type"] !== "/cosmos.crypto.secp256k1.PubKey") throw new Error("This account type is not supported by this page.");
  return { number: BigInt(base.account_number), sequence: BigInt(base.sequence), pub: base.pub_key ? unb64(base.pub_key.key) : null };
}

function sendMsg(from, to, amount) {
  const m = MsgSend.fromPartial({ fromAddress: from, toAddress: to, amount: [{ denom: "uatom", amount: amount.toString() }] });
  return { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: MsgSend.encode(m).finish() };
}

// Drain guard: decode the exact body and auth info bytes and check every field.
export function checkBytes(bodyBytes, authInfoBytes, req, payer, pub) {
  const stop = (m) => { throw new Error(m + ", so the payment was stopped."); };
  const s = split(req.amt);
  if (s.fee <= 0n) stop("The amount is too small for the 0.25% fee");
  const b = TxBody.decode(bodyBytes);
  if (!eq(TxBody.encode(b).finish(), bodyBytes)) stop("The transaction body is not in canonical form");
  if (b.messages.length !== 2) stop("The transaction does not have exactly two sends");
  if (b.memo || (b.extensionOptions && b.extensionOptions.length) || (b.nonCriticalExtensionOptions && b.nonCriticalExtensionOptions.length) || (b.timeoutHeight && b.timeoutHeight !== 0n)) stop("The transaction has unexpected fields");
  const want = [[req.to, s.recv, "recipient"], [FEE_RECIPIENT, s.fee, "fee"]];
  for (let i = 0; i < 2; i++) {
    if (b.messages[i].typeUrl !== "/cosmos.bank.v1beta1.MsgSend") stop("A message is not a plain bank send");
    const m = MsgSend.decode(b.messages[i].value);
    if (m.fromAddress !== payer) stop("A send would not be paid by your wallet");
    if (m.toAddress !== want[i][0]) stop(i === 0 ? "The recipient does not match the payment link" : "The fee recipient does not match");
    if (m.amount.length !== 1 || m.amount[0].denom !== "uatom") stop("A send is not in ATOM");
    if (m.amount[0].amount !== want[i][1].toString()) stop(i === 0 ? "The recipient amount is not 99.75%" : "The fee amount is not 0.25%");
  }
  if (s.recv + s.fee !== req.amt) stop("The amounts do not add up");
  const ai = AuthInfo.decode(authInfoBytes);
  if (!eq(AuthInfo.encode(ai).finish(), authInfoBytes)) stop("The transaction auth info is not in canonical form");
  if (ai.signerInfos.length !== 1) stop("The transaction asks for an unexpected signer");
  const si = ai.signerInfos[0];
  if (!si.publicKey || si.publicKey.typeUrl !== "/cosmos.crypto.secp256k1.PubKey") stop("The signer key type is unexpected");
  if (pub && !eq(PubKey.decode(si.publicKey.value).key, pub)) stop("The signer key does not match your wallet");
  if (!si.modeInfo || !si.modeInfo.single || si.modeInfo.single.mode !== 1) stop("The signature mode is unexpected");
  if (!ai.fee || ai.fee.granter || ai.fee.payer) stop("The transaction asks for an unexpected fee payer");
  if (ai.fee.amount.length !== 1 || ai.fee.amount[0].denom !== "uatom") stop("The network fee is not paid in ATOM");
  const gasFee = BigInt(ai.fee.amount[0].amount || "0");
  if (gasFee > 200000n) stop("The network fee is unexpectedly high");
  return { recv: s.recv, fee: s.fee, gasFee, messages: b.messages.map((x) => { const m = MsgSend.decode(x.value); return { type: x.typeUrl, from: m.fromAddress, to: m.toAddress, amount: m.amount[0].amount, denom: m.amount[0].denom }; }) };
}

// Builds the unsigned transaction. acct = { number, sequence, pub } can be supplied for tests.
export async function buildChecked(req, payer, pubkeyFromWallet, acct) {
  if (!isCosmosAddr(req.to)) throw new Error("This payment link has an invalid recipient.");
  if (!isCosmosAddr(payer)) throw new Error("The wallet did not share a valid Cosmos Hub account.");
  const s = split(req.amt);
  if (s.fee <= 0n) throw new Error("The amount is too small for the 0.25% fee.");
  const body = TxBody.fromPartial({ messages: [sendMsg(payer, req.to, s.recv), sendMsg(payer, FEE_RECIPIENT, s.fee)], memo: "" });
  const bodyBytes = TxBody.encode(body).finish();
  const acc = acct || await accountInfo(payer);
  if (acc.pub && pubkeyFromWallet && !eq(pubkeyFromWallet, acc.pub)) throw new Error("The wallet key does not match the account on chain.");
  if (!acc.pub) acc.pub = pubkeyFromWallet;
  if (!acc.pub || acc.pub.length !== 33) throw new Error("The wallet did not share its public key.");
  let gas = 200000n;
  if (!acct) {
    const ai0 = AuthInfo.fromPartial({ signerInfos: [{ publicKey: { typeUrl: "/cosmos.crypto.secp256k1.PubKey", value: PubKey.encode({ key: acc.pub }).finish() }, modeInfo: { single: { mode: 1 } }, sequence: acc.sequence }], fee: { amount: [], gasLimit: 1000000n } });
    const sim = TxRaw.encode(TxRaw.fromPartial({ bodyBytes, authInfoBytes: AuthInfo.encode(ai0).finish(), signatures: [new Uint8Array(64)] })).finish();
    const sr = await getJson(REST + "/cosmos/tx/v1beta1/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx_bytes: b64(sim) }) });
    if (sr.ok && sr.j && sr.j.gas_info) gas = BigInt(Math.ceil(Number(sr.j.gas_info.gas_used) * 1.5));
  }
  if (gas > 1000000n) gas = 1000000n;
  const feeAmt = BigInt(Math.ceil(Number(gas) * GAS_PRICE));
  const authInfo = AuthInfo.fromPartial({ signerInfos: [{ publicKey: { typeUrl: "/cosmos.crypto.secp256k1.PubKey", value: PubKey.encode({ key: acc.pub }).finish() }, modeInfo: { single: { mode: 1 } }, sequence: acc.sequence }], fee: { amount: [{ denom: "uatom", amount: feeAmt.toString() }], gasLimit: gas } });
  const authInfoBytes = AuthInfo.encode(authInfo).finish();
  const checked = checkBytes(bodyBytes, authInfoBytes, req, payer, acc.pub);
  return { bodyBytes, authInfoBytes, accountNumber: acc.number, gasFee: checked.gasFee, checked };
}

if (typeof window !== "undefined") window.SR_ATOM_ADDR = { ok: (a) => isCosmosAddr(a), norm: (a) => String(a || "") };

// ---------------- checkout UI ----------------
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  if (qs.get("chain") === "cosmos" && qs.has("to")) initCheckout();

  function walletChoices() {
    const out = [];
    if (window.keplr && window.keplr.signDirect) out.push(window.keplr);
    if (window.leap && window.leap.signDirect && window.leap !== window.keplr) out.push(window.leap);
    if (window.cosmostation && window.cosmostation.providers && window.cosmostation.providers.keplr && window.cosmostation.providers.keplr.signDirect) out.push(window.cosmostation.providers.keplr);
    return out;
  }
  const bytesOf = (x) => typeof x === "string" ? unb64(x) : Uint8Array.from(x);

  function initCheckout() {
    const pstatus = (m, err) => { const el = $("p-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const cfstatus = (m, err) => { const el = $("cf-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const short = (x) => x ? x.slice(0, 10) + "\u2026" + x.slice(-4) : "";
    let req = null, wallet = null, account = null, walletPub = null, busy = false, done = false;
    const label = (qs.get("label") || "").slice(0, 60);
    const to = (qs.get("to") || "").trim(), tk = qs.get("token") || "";
    if (!isCosmosAddr(to) || tk !== "ATOM") { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    const any = qs.get("amount") === "any";
    const amt = any ? null : toBase(qs.get("amount"));
    if (!any && (!amt || split(amt).fee === 0n)) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to, amt, any };
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
    $("p-chain").textContent = "Cosmos Hub";
    $("p-to").textContent = req.to;
    const show = () => {
      if (!req.amt) { $("p-amt").textContent = "ATOM"; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-pay").disabled = true; return; }
      const s = split(req.amt);
      $("p-amt").textContent = fmt(req.amt);
      $("p-recv").textContent = fmt(s.recv);
      $("p-fee").textContent = fmt(s.fee);
      $("p-pay").disabled = done || s.fee === 0n;
    };
    if (any) {
      $("p-any").hidden = false;
      $("p-any-amt").addEventListener("input", () => {
        if (done) return;
        const x = toBase($("p-any-amt").value);
        req.amt = x && split(x).fee > 0n ? x : null;
        show();
      });
    }
    show();
    if ($("p-leftover")) $("p-leftover").hidden = true;

    $("p-pay").addEventListener("click", () => {
      if (!req.amt) return pstatus("Enter the amount you want to pay.", true);
      const s = split(req.amt);
      $("cf-pay").textContent = fmt(req.amt);
      $("cf-chain").textContent = "Cosmos Hub";
      $("cf-to").textContent = req.to;
      $("cf-recv").textContent = fmt(s.recv);
      $("cf-fee").textContent = fmt(s.fee);
      $("cf-feeto").textContent = FEE_RECIPIENT;
      cfstatus(""); $("p-modal").hidden = false;
    });
    $("cf-back").addEventListener("click", () => { $("p-modal").hidden = true; });

    async function connect() {
      if (wallet && account) return account;
      const list = walletChoices();
      if (!list.length) throw new Error("No Cosmos wallet found in this browser. Install Keplr or Leap to pay.");
      cfstatus("Connect your Cosmos wallet\u2026");
      const w = list[0];
      await w.enable(CHAIN);
      const k = await w.getKey(CHAIN);
      if (!k || !isCosmosAddr(k.bech32Address)) throw new Error("The wallet did not share a valid Cosmos Hub account.");
      wallet = w; account = k.bech32Address; walletPub = k.pubKey ? Uint8Array.from(k.pubKey) : null;
      $("p-wallet").textContent = short(account);
      return account;
    }
    function showReceipt(payer, hash, b) {
      const box = $("p-receipt"); if (!box) return;
      const s = split(req.amt);
      const lines = [
        ["Status", "Submitted to Cosmos Hub (waiting for confirmation)"],
        ["Amount paid", fmt(req.amt)],
        ["Recipient received", fmt(s.recv)],
        ["Fee (0.25%)", fmt(s.fee)],
        ["Network fee", fmt(b.gasFee)],
        ["Network", "Cosmos Hub"],
        ["Recipient", req.to],
        ["Paid from", payer],
      ];
      if (label) lines.push(["Label", label]);
      lines.push(["Time", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"]);
      box.textContent = "";
      const h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
      const det = document.createElement("div"); det.className = "cdetails";
      for (const [k, v] of lines) { const row = document.createElement("div"); row.className = "crow"; const a = document.createElement("span"); a.textContent = k; const c = document.createElement("span"); c.className = "mono"; c.textContent = v; row.appendChild(a); row.appendChild(c); det.appendChild(row); }
      const link = document.createElement("a"); link.href = "https://www.mintscan.io/cosmos/tx/" + encodeURIComponent(hash); link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "View transaction: " + hash;
      det.appendChild(link);
      box.appendChild(det);
      box.hidden = false;
      const st = det.querySelectorAll(".crow span")[1];
      const poll = async (n) => {
        const rr = await getJson(REST + "/cosmos/tx/v1beta1/txs/" + hash);
        const tr = rr.j && rr.j.tx_response;
        if (rr.ok && tr) { st.textContent = tr.code ? "Failed on Cosmos Hub" : "Confirmed on Cosmos Hub"; return; }
        if (n < 20) setTimeout(() => poll(n + 1), 6000);
        else st.textContent = "Submitted to Cosmos Hub (confirmation not seen yet)";
      };
      setTimeout(() => poll(0), 6000);
    }

    $("cf-confirm").addEventListener("click", async () => {
      if (!req || !req.amt || busy || done) return;
      const btn = $("cf-confirm"); btn.disabled = true; busy = true;
      try {
        const payer = await connect();
        cfstatus("Preparing the transaction and checking it\u2026");
        const built = await buildChecked(req, payer, walletPub);
        checkBytes(built.bodyBytes, built.authInfoBytes, req, payer, walletPub);
        cfstatus("Approve the payment in your wallet. Network fee about " + fmt(built.gasFee) + ".");
        const signed = await wallet.signDirect(CHAIN, payer, { bodyBytes: built.bodyBytes, authInfoBytes: built.authInfoBytes, chainId: CHAIN, accountNumber: built.accountNumber });
        if (!signed || !signed.signed || !signed.signature) throw new Error("The wallet did not return a signature.");
        const sb = bytesOf(signed.signed.bodyBytes), sa = bytesOf(signed.signed.authInfoBytes);
        if (!eq(sb, built.bodyBytes) || !eq(sa, built.authInfoBytes)) throw new Error("The wallet signed a different transaction, so nothing was sent.");
        checkBytes(sb, sa, req, payer, walletPub);
        const sig = bytesOf(signed.signature.signature);
        const raw = TxRaw.encode(TxRaw.fromPartial({ bodyBytes: built.bodyBytes, authInfoBytes: built.authInfoBytes, signatures: [sig] })).finish();
        cfstatus("Sending the payment\u2026");
        const br = await getJson(REST + "/cosmos/tx/v1beta1/txs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx_bytes: b64(raw), mode: "BROADCAST_MODE_SYNC" }) });
        const tr = br.j && br.j.tx_response;
        if (!br.ok || !tr) throw new Error("The transaction could not be sent.");
        if (tr.code) throw new Error("The transaction was rejected: " + String(tr.raw_log || "").slice(0, 160));
        done = true; $("p-modal").hidden = true;
        const el = $("p-status"); el.className = "status"; el.textContent = "Payment sent. Transaction: " + tr.txhash;
        $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
        showReceipt(payer, String(tr.txhash), built);
      } catch (e) {
        const m = e && e.message ? e.message : String(e);
        cfstatus(/reject|declin|cancel|closed|denied/i.test(m) ? "The request was declined in the wallet." : m.slice(0, 240), true);
      } finally { busy = false; btn.disabled = false; }
    });
  }
}
