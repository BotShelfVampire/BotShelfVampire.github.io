// SwapRoute Pay on Aptos: payment links, gift links and payment buttons paid in APT.
// Non-custodial: the payer's own Aptos wallet signs and submits one transaction that calls the standard
// entry function 0x1::aptos_account::batch_transfer_fungible_assets with APT: 99.75% to the recipient and
// the 0.25% fee to the fixed fee address. No script payload. No custody.
// The payload is encoded to BCS bytes, decoded again, and checked before the wallet is asked to sign.
// The fee (0.25%) and its recipient are fixed here and never read from the URL.

export const FEE_RECIPIENT = "0x8153e3b24171a17a8dce96b11e11d95328cc4ec193595b3865f31cc91b93422c";
export const FEE_BPS = 25n;
export const ENTRY = "0x1::aptos_account::batch_transfer_fungible_assets";
const APT_METADATA = "0x" + "0".repeat(63) + "a";
const APT_METADATA_FULL = APT_METADATA;
const DEC = 8;
const NODE = "https://aptos-rest.publicnode.com/v1";

export function split(total) { const fee = total * FEE_BPS / 10000n; return { fee, recv: total - fee }; }
export function normAddr(a) {
  if (typeof a === "string") a = a.trim();
  else if (a && typeof a.toString === "function") a = a.toString();
  if (typeof a !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(a)) return null;
  return "0x" + a.slice(2).toLowerCase().padStart(64, "0");
}
export function isAptosAddr(a) { const n = normAddr(a); return !!n && !/^0x0{64}$/.test(n); }
export function toBase(v) {
  const s = String(v || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const [i, f = ""] = s.split(".");
  if (f.length > DEC) return null;
  const n = BigInt(i || "0") * 10n ** BigInt(DEC) + BigInt((f + "0".repeat(DEC)).slice(0, DEC) || "0");
  return n > 0n ? n : null;
}
export function fmt(n) { n = BigInt(n); const b = 10n ** BigInt(DEC); const f = (n % b).toString().padStart(DEC, "0").replace(/0+$/, ""); return (n / b).toString() + (f ? "." + f : "") + " APT"; }
const hexToBytes = (h) => { h = h.replace(/^0x/, ""); const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16); return o; };
const bytesToHex = (b) => "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
function uleb(n) { const o = []; while (n >= 128) { o.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } o.push(n); return o; }
function u64le(v) { v = BigInt(v); const o = []; for (let i = 0; i < 8; i++) { o.push(Number(v & 0xffn)); v >>= 8n; } return o; }

export function buildPayload(req) {
  if (!isAptosAddr(req.to)) throw new Error("This payment link has an invalid recipient.");
  const s = split(req.amt);
  if (s.fee <= 0n) throw new Error("The amount is too small for the 0.25% fee.");
  return { function: ENTRY, typeArguments: [], functionArguments: [APT_METADATA, [normAddr(req.to), FEE_RECIPIENT], [s.recv.toString(), s.fee.toString()]] };
}

// BCS encoding of a TransactionPayload::EntryFunction.
export function encodePayload(p) {
  const out = [];
  out.push(...uleb(2)); // EntryFunction variant
  const [addr, module, fn] = p.function.split("::");
  out.push(...hexToBytes(normAddr(addr)));
  const m = new TextEncoder().encode(module); out.push(...uleb(m.length), ...m);
  const f = new TextEncoder().encode(fn); out.push(...uleb(f.length), ...f);
  out.push(...uleb(p.typeArguments.length));
  const args = [];
  const meta = [APT_METADATA.length ? 0 : 0];
  // arg 0: metadata object address (32 bytes)
  args.push(Array.from(hexToBytes(normAddr(p.functionArguments[0]))));
  // arg 1: vector<address>
  const recips = p.functionArguments[1];
  const v1 = [...uleb(recips.length)]; for (const a of recips) v1.push(...hexToBytes(normAddr(a)));
  args.push(v1);
  // arg 2: vector<u64>
  const amts = p.functionArguments[2];
  const v2 = [...uleb(amts.length)]; for (const a of amts) v2.push(...u64le(a));
  args.push(v2);
  out.push(...uleb(args.length));
  for (const a of args) out.push(...uleb(a.length), ...a);
  return Uint8Array.from(out);
}

// BCS decoder for the same structure; rejects trailing bytes.
export function decodePayload(bytes) {
  let o = 0;
  const need = (n) => { if (o + n > bytes.length) throw new Error("truncated"); };
  const rdUleb = () => { let r = 0, sh = 0; for (;;) { need(1); const b = bytes[o++]; r += (b & 0x7f) * 2 ** sh; if (!(b & 0x80)) return r; sh += 7; if (sh > 35) throw new Error("bad uleb"); } };
  const rd = (n) => { need(n); const s = bytes.slice(o, o + n); o += n; return s; };
  const rdStr = () => new TextDecoder().decode(rd(rdUleb()));
  const variant = rdUleb();
  const address = bytesToHex(rd(32));
  const module = rdStr();
  const fn = rdStr();
  const tyLen = rdUleb();
  const typeArguments = []; for (let i = 0; i < tyLen; i++) typeArguments.push(rdUleb());
  const n = rdUleb();
  const args = []; for (let i = 0; i < n; i++) args.push(rd(rdUleb()));
  if (o !== bytes.length) throw new Error("trailing bytes");
  return { variant, address, module, fn, typeArguments, args };
}
function rdU64(b, o) { let v = 0n; for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[o + i]); return v; }

// Drain guard: decode the BCS bytes and check every field.
export function verifyBytes(bytes, req) {
  const stop = (m) => { throw new Error(m + ", so the payment was stopped."); };
  let d;
  try { d = decodePayload(bytes); } catch (e) { stop("The transaction could not be decoded"); }
  const s = split(req.amt);
  if (s.fee <= 0n) stop("The amount is too small for the 0.25% fee");
  if (d.variant !== 2) stop("The transaction is not a standard entry function call");
  if (d.address !== "0x" + "0".repeat(63) + "1" || d.module !== "aptos_account" || d.fn !== "batch_transfer_fungible_assets") stop("The transaction calls an unexpected function");
  if (d.typeArguments.length !== 0) stop("The transaction has unexpected type arguments");
  if (d.args.length !== 3) stop("The transaction has unexpected arguments");
  if (d.args[0].length !== 32 || bytesToHex(d.args[0]) !== APT_METADATA) stop("The token is not APT");
  const r = d.args[1];
  if (r.length !== 1 + 64 || r[0] !== 2) stop("The transaction does not pay exactly two recipients");
  if (bytesToHex(r.slice(1, 33)) !== normAddr(req.to)) stop("The recipient does not match the payment link");
  if (bytesToHex(r.slice(33, 65)) !== FEE_RECIPIENT) stop("The fee recipient does not match");
  const a = d.args[2];
  if (a.length !== 1 + 16 || a[0] !== 2) stop("The transaction does not have exactly two amounts");
  if (rdU64(a, 1) !== s.recv) stop("The recipient amount is not 99.75%");
  if (rdU64(a, 9) !== s.fee) stop("The fee amount is not 0.25%");
  if (s.recv + s.fee !== req.amt) stop("The amounts do not add up");
  return { function: ENTRY, metadata: APT_METADATA, recipients: [normAddr(req.to), FEE_RECIPIENT], amounts: [s.recv, s.fee] };
}

export function buildChecked(req) {
  const payload = buildPayload(req);
  const bytes = encodePayload(payload);
  const checked = verifyBytes(bytes, req);
  return { payload, bytes, checked };
}

// Checks a payload object as the wallet would receive it (function, type arguments, arguments).
export function verifyPayloadObject(p, req) {
  const stop = (m) => { throw new Error(m + ", so the payment was stopped."); };
  if (!p || typeof p !== "object") stop("The transaction payload is missing");
  const keys = Object.keys(p).sort().join(",");
  if (keys !== "function,functionArguments,typeArguments") stop("The transaction payload has unexpected fields");
  if (p.function !== ENTRY) stop("The transaction calls an unexpected function");
  if (!Array.isArray(p.typeArguments) || p.typeArguments.length !== 0) stop("The transaction has unexpected type arguments");
  if (!Array.isArray(p.functionArguments) || p.functionArguments.length !== 3) stop("The transaction has unexpected arguments");
  return verifyBytes(encodePayload(p), req);
}

if (typeof window !== "undefined") window.SR_APT_ADDR = { ok: (a) => isAptosAddr(a), norm: (a) => normAddr(a) };

// ---------------- checkout UI ----------------
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  if (qs.get("chain") === "aptos" && qs.has("to")) initCheckout();

  const wallets = new Map();
  function addWallets(list) {
    for (const w of list || []) {
      if (!w || !w.features || !w.features["standard:connect"] || !w.features["aptos:signAndSubmitTransaction"]) continue;
      if (!(w.chains || []).some((c) => String(c).startsWith("aptos:"))) continue;
      wallets.set(w.name, w);
    }
  }
  try {
    window.addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail.register({ register: (...ws) => addWallets(ws) }); } catch (_) {} });
    window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register: (...ws) => addWallets(ws) } }));
  } catch (_) {}

  function initCheckout() {
    const pstatus = (m, err) => { const el = $("p-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const cfstatus = (m, err) => { const el = $("cf-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const short = (x) => x ? x.slice(0, 6) + "\u2026" + x.slice(-4) : "";
    let req = null, wallet = null, account = null, busy = false, done = false;
    const label = (qs.get("label") || "").slice(0, 60);
    const to = normAddr((qs.get("to") || "").trim()), tk = qs.get("token") || "";
    if (!to || !isAptosAddr(to) || tk !== "APT") { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    const any = qs.get("amount") === "any";
    const amt = any ? null : toBase(qs.get("amount"));
    if (!any && (!amt || split(amt).fee === 0n)) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to, amt, any };
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
    $("p-chain").textContent = "Aptos";
    $("p-to").textContent = req.to;
    const show = () => {
      if (!req.amt) { $("p-amt").textContent = "APT"; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-pay").disabled = true; return; }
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
      $("cf-chain").textContent = "Aptos";
      $("cf-to").textContent = req.to;
      $("cf-recv").textContent = fmt(s.recv);
      $("cf-fee").textContent = fmt(s.fee);
      $("cf-feeto").textContent = FEE_RECIPIENT;
      cfstatus(""); $("p-modal").hidden = false;
    });
    $("cf-back").addEventListener("click", () => { $("p-modal").hidden = true; });

    async function connect() {
      if (wallet && account) return account;
      const list = Array.from(wallets.values());
      if (!list.length) throw new Error("No Aptos wallet found in this browser. Install an Aptos wallet extension to pay.");
      cfstatus("Connect your Aptos wallet\u2026");
      const w = list[0];
      const res = await w.features["standard:connect"].connect();
      const accs = (res && res.accounts) || w.accounts || [];
      const acc = accs.find((a) => (a.chains || []).includes("aptos:mainnet")) || accs[0];
      if (!acc || !isAptosAddr(acc.address)) throw new Error("The wallet did not share a valid Aptos account.");
      if (acc.chains && acc.chains.length && !acc.chains.some((c) => c === "aptos:mainnet")) throw new Error("Switch your Aptos wallet to mainnet.");
      wallet = w; account = acc;
      $("p-wallet").textContent = short(normAddr(acc.address));
      return acc;
    }
    async function waitForTx(hash) {
      for (let i = 0; i < 20; i++) {
        try {
          const r = await fetch(NODE + "/transactions/by_hash/" + hash);
          if (r.ok) { const j = await r.json(); if (j && j.type === "user_transaction") return j; }
        } catch (e) {}
        await new Promise((res) => setTimeout(res, 1500));
      }
      return null;
    }
    // After the wallet submits, read the transaction back from the chain and check its payload.
    function checkOnChain(tx, payer) {
      const p = tx.payload || {};
      if (p.type !== "entry_function_payload" || p.function !== ENTRY) return false;
      if (normAddr(tx.sender) !== normAddr(payer)) return false;
      const a = p.arguments || [];
      if (a.length !== 3 || normAddr(a[0] && typeof a[0] === "object" ? a[0].inner : a[0]) !== APT_METADATA_FULL) return false;
      const s = split(req.amt);
      return a[1].length === 2 && normAddr(a[1][0]) === req.to && normAddr(a[1][1]) === FEE_RECIPIENT && String(a[2][0]) === s.recv.toString() && String(a[2][1]) === s.fee.toString();
    }
    function showReceipt(payer, hash, statusText) {
      const box = $("p-receipt"); if (!box) return;
      const s = split(req.amt);
      const lines = [
        ["Status", statusText],
        ["Amount paid", fmt(req.amt)],
        ["Recipient received", fmt(s.recv)],
        ["Fee (0.25%)", fmt(s.fee)],
        ["Network", "Aptos"],
        ["Recipient", req.to],
        ["Paid from", payer],
      ];
      if (label) lines.push(["Label", label]);
      lines.push(["Time", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"]);
      box.textContent = "";
      const h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
      const det = document.createElement("div"); det.className = "cdetails";
      for (const [k, v] of lines) { const row = document.createElement("div"); row.className = "crow"; const a = document.createElement("span"); a.textContent = k; const c = document.createElement("span"); c.className = "mono"; c.textContent = v; row.appendChild(a); row.appendChild(c); det.appendChild(row); }
      if (hash) { const link = document.createElement("a"); link.href = "https://explorer.aptoslabs.com/txn/" + encodeURIComponent(hash) + "?network=mainnet"; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "View transaction: " + hash; det.appendChild(link); }
      box.appendChild(det);
      box.hidden = false;
    }

    $("cf-confirm").addEventListener("click", async () => {
      if (!req || !req.amt || busy || done) return;
      const btn = $("cf-confirm"); btn.disabled = true; busy = true;
      try {
        const acc = await connect();
        const payer = normAddr(acc.address);
        cfstatus("Preparing the transaction and checking it\u2026");
        const b = buildChecked(req);
        verifyBytes(b.bytes, req);
        verifyPayloadObject(b.payload, req);
        cfstatus("Approve the payment in your wallet\u2026");
        const res = await wallet.features["aptos:signAndSubmitTransaction"].signAndSubmitTransaction({ payload: b.payload, account: acc });
        const hash = res && (res.hash || (res.result && res.result.hash));
        done = true; $("p-modal").hidden = true;
        let statusText = "Signed and submitted by your wallet";
        if (hash) {
          const tx = await waitForTx(String(hash));
          if (tx) statusText = !tx.success ? "Failed on Aptos" : checkOnChain(tx, payer) ? "Confirmed on Aptos (transaction checked on chain)" : "Confirmed on Aptos (payload differs from the checked one)";
          else statusText = "Submitted to Aptos (confirmation not seen yet)";
        }
        const el = $("p-status"); el.className = "status"; el.textContent = "Payment sent. " + statusText + "." + (hash ? " Transaction: " + hash : "");
        $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
        showReceipt(payer, hash ? String(hash) : null, statusText);
      } catch (e) {
        const m = e && e.message ? e.message : String(e);
        cfstatus(/reject|declin|cancel|closed|denied/i.test(m) ? "The request was declined in the wallet." : m.slice(0, 240), true);
      } finally { busy = false; btn.disabled = false; }
    });
  }
}
