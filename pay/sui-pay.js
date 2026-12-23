// SwapRoute Pay on Sui: payment links, gift links and payment buttons paid in SUI.
// Non-custodial: the payer's own Sui wallet signs and sends one transaction that splits two coins from the
// payer's SUI and transfers 99.75% to the recipient and the 0.25% fee to the fixed fee address.
// The transaction is decoded and checked command by command before the wallet is asked to sign.
// The fee (0.25%) and its recipient are fixed here and never read from the URL.
import { Transaction, SuiGraphQLClient } from "./sui-sdk.bundle.js";

export const FEE_RECIPIENT = "0x711ec17bc04d82d6b9da72922647c71772973de42a84c9c89ebf6f08fa582557";
export const FEE_BPS = 25n;
const DEC = 9;
const gql = typeof window !== "undefined" ? new SuiGraphQLClient({ url: "https://graphql.mainnet.sui.io/graphql", network: "mainnet" }) : null;

export function split(total) { const fee = total * FEE_BPS / 10000n; return { fee, recv: total - fee }; }
export function isSuiAddr(a) { return typeof a === "string" && /^0x[0-9a-fA-F]{64}$/.test(a) && !/^0x0{64}$/i.test(a); }
export function normAddr(a) { return String(a || "").toLowerCase(); }
export function toBase(v) {
  const s = String(v || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const [i, f = ""] = s.split(".");
  if (f.length > DEC) return null;
  const n = BigInt(i || "0") * 10n ** BigInt(DEC) + BigInt((f + "0".repeat(DEC)).slice(0, DEC) || "0");
  return n > 0n ? n : null;
}
export function fmt(n) { n = BigInt(n); const b = 10n ** BigInt(DEC); const f = (n % b).toString().padStart(DEC, "0").replace(/0+$/, ""); return (n / b).toString() + (f ? "." + f : "") + " SUI"; }
function b64ToBytes(b64) { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function hex(bytes) { return "0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""); }
function leU64(bytes) { if (bytes.length !== 8) return null; let v = 0n; for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]); return v; }

export function buildTx(req, payer) {
  if (!isSuiAddr(req.to)) throw new Error("This payment link has an invalid recipient.");
  if (!isSuiAddr(payer)) throw new Error("The wallet did not share a valid Sui address.");
  const s = split(req.amt);
  if (s.fee <= 0n) throw new Error("The amount is too small for the 0.25% fee.");
  const tx = new Transaction();
  tx.setSender(payer);
  const [recvCoin, feeCoin] = tx.splitCoins(tx.gas, [tx.pure.u64(s.recv), tx.pure.u64(s.fee)]);
  tx.transferObjects([recvCoin], tx.pure.address(normAddr(req.to)));
  tx.transferObjects([feeCoin], tx.pure.address(FEE_RECIPIENT));
  return tx;
}

// Drain guard: decode the transaction JSON and check every input and command.
export function verifyJson(j, req, payer) {
  const stop = (m) => { throw new Error(m + ", so the payment was stopped."); };
  if (!j || typeof j !== "object") stop("The transaction could not be decoded");
  if (!j.sender || normAddr(j.sender) !== normAddr(payer)) stop("The transaction sender is not your wallet");
  if (j.expiration !== null && j.expiration !== undefined) stop("The transaction has an unexpected expiration");
  const g = j.gasData || {};
  if (g.owner && normAddr(g.owner) !== normAddr(payer)) stop("The gas is not paid by your wallet");
  const s = split(req.amt);
  const inputs = j.inputs || [];
  if (inputs.length !== 4) stop("The transaction has unexpected inputs");
  const pure = (i) => { const x = inputs[i]; if (!x || Object.keys(x).length !== 1 || !x.Pure || typeof x.Pure.bytes !== "string") stop("The transaction has an unexpected input"); return b64ToBytes(x.Pure.bytes); };
  if (leU64(pure(0)) !== s.recv) stop("The recipient amount is not 99.75%");
  if (leU64(pure(1)) !== s.fee) stop("The fee amount is not 0.25%");
  const addr = (i) => { const b = pure(i); if (b.length !== 32) stop("The transaction has an invalid address"); return hex(b); };
  if (addr(2) !== normAddr(req.to)) stop("The recipient does not match the payment link");
  if (addr(3) !== FEE_RECIPIENT) stop("The fee recipient does not match");
  if (s.recv + s.fee !== req.amt) stop("The amounts do not add up");
  const cmds = j.commands || [];
  if (cmds.length !== 3) stop("The transaction does not have exactly three commands");
  const only = (c, k) => c && Object.keys(c).length === 1 && c[k];
  const sp = only(cmds[0], "SplitCoins");
  if (!sp || !sp.coin || sp.coin.GasCoin !== true || Object.keys(sp.coin).length !== 1) stop("The payment is not split from your own SUI");
  if (!Array.isArray(sp.amounts) || sp.amounts.length !== 2 || sp.amounts[0].Input !== 0 || sp.amounts[1].Input !== 1 || Object.keys(sp.amounts[0]).length !== 1 || Object.keys(sp.amounts[1]).length !== 1) stop("The split amounts do not match");
  const checkTransfer = (c, nested, input) => {
    const t = only(c, "TransferObjects");
    if (!t || !Array.isArray(t.objects) || t.objects.length !== 1) stop("The transaction has an unexpected transfer");
    const o = t.objects[0];
    if (!o.NestedResult || o.NestedResult.length !== 2 || o.NestedResult[0] !== 0 || o.NestedResult[1] !== nested || Object.keys(o).length !== 1) stop("The transaction transfers an unexpected object");
    if (!t.address || t.address.Input !== input || Object.keys(t.address).length !== 1) stop("The transaction transfers to an unexpected address");
  };
  checkTransfer(cmds[1], 0, 2);
  checkTransfer(cmds[2], 1, 3);
  return { recv: s.recv, fee: s.fee, recipient: normAddr(req.to), feeRecipient: FEE_RECIPIENT };
}

export async function buildChecked(req, payer) {
  const tx = buildTx(req, payer);
  const json = await tx.toJSON({ client: gql });
  const checked = verifyJson(JSON.parse(json), req, payer);
  return { tx, json, checked };
}

if (typeof window !== "undefined") window.SR_SUI_ADDR = { ok: (a) => isSuiAddr(a), norm: (a) => normAddr(a) };

// ---------------- checkout UI ----------------
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  if (qs.get("chain") === "sui" && qs.has("to")) initCheckout();

  const wallets = new Map();
  function addWallets(list) { for (const w of list || []) { if (!w || !w.features || !w.features["standard:connect"]) continue; if (!(w.chains || []).some((c) => String(c).startsWith("sui:"))) continue; if (w.features["sui:signAndExecuteTransaction"] || w.features["sui:signAndExecuteTransactionBlock"]) wallets.set(w.name, w); } }
  try {
    window.addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail.register({ register: (...ws) => addWallets(ws) }); } catch (x) {} });
    window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register: (...ws) => addWallets(ws) } }));
  } catch (e) {}

  function initCheckout() {
    const pstatus = (m, err) => { const el = $("p-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const cfstatus = (m, err) => { const el = $("cf-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const short = (x) => x ? x.slice(0, 6) + "\u2026" + x.slice(-4) : "";
    let req = null, wallet = null, account = null, busy = false, done = false;
    const label = (qs.get("label") || "").slice(0, 60);
    const to = normAddr((qs.get("to") || "").trim()), tk = qs.get("token") || "";
    if (!isSuiAddr(to) || tk !== "SUI") { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    const any = qs.get("amount") === "any";
    const amt = any ? null : toBase(qs.get("amount"));
    if (!any && (!amt || split(amt).fee === 0n)) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to, amt, any };
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
    $("p-chain").textContent = "Sui";
    $("p-to").textContent = req.to;
    const show = () => {
      if (!req.amt) { $("p-amt").textContent = "SUI"; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-pay").disabled = true; return; }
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
      $("cf-chain").textContent = "Sui";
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
      if (!list.length) throw new Error("No Sui wallet found in this browser. Install a Sui wallet extension to pay.");
      cfstatus("Connect your Sui wallet\u2026");
      const w = list[0];
      const res = await w.features["standard:connect"].connect();
      const accs = (res && res.accounts) || w.accounts || [];
      const acc = accs.find((a) => (a.chains || []).includes("sui:mainnet")) || accs[0];
      if (!acc || !isSuiAddr(acc.address)) throw new Error("The wallet did not share a valid Sui account.");
      if (acc.chains && acc.chains.length && !acc.chains.includes("sui:mainnet")) throw new Error("Switch your Sui wallet to mainnet.");
      wallet = w; account = acc;
      $("p-wallet").textContent = short(acc.address);
      return acc;
    }
    function showReceipt(payer, digest) {
      const box = $("p-receipt"); if (!box) return;
      const s = split(req.amt);
      const lines = [
        ["Status", digest ? "Submitted to Sui by your wallet" : "Signed and sent by your wallet"],
        ["Amount paid", fmt(req.amt)],
        ["Recipient received", fmt(s.recv)],
        ["Fee (0.25%)", fmt(s.fee)],
        ["Network", "Sui"],
        ["Recipient", req.to],
        ["Paid from", payer],
      ];
      if (label) lines.push(["Label", label]);
      lines.push(["Time", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"]);
      box.textContent = "";
      const h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
      const det = document.createElement("div"); det.className = "cdetails";
      for (const [k, v] of lines) { const row = document.createElement("div"); row.className = "crow"; const a = document.createElement("span"); a.textContent = k; const c = document.createElement("span"); c.className = "mono"; c.textContent = v; row.appendChild(a); row.appendChild(c); det.appendChild(row); }
      if (digest) { const link = document.createElement("a"); link.href = "https://suiscan.xyz/mainnet/tx/" + encodeURIComponent(digest); link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "View transaction: " + digest; det.appendChild(link); }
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
        const b = await buildChecked(req, payer);
        verifyJson(JSON.parse(await b.tx.toJSON({ client: gql })), req, payer);
        cfstatus("Approve the payment in your wallet\u2026");
        let digest = null;
        if (wallet.features["sui:signAndExecuteTransaction"]) {
          const res = await wallet.features["sui:signAndExecuteTransaction"].signAndExecuteTransaction({ transaction: b.tx, account: acc, chain: "sui:mainnet" });
          digest = res && res.digest;
        } else {
          const res = await wallet.features["sui:signAndExecuteTransactionBlock"].signAndExecuteTransactionBlock({ transactionBlock: b.tx, account: acc, chain: "sui:mainnet" });
          digest = res && res.digest;
        }
        done = true; $("p-modal").hidden = true;
        const el = $("p-status"); el.className = "status"; el.textContent = "Payment sent." + (digest ? " Transaction: " + digest : "");
        $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
        showReceipt(payer, digest);
      } catch (e) {
        const m = e && e.message ? e.message : String(e);
        cfstatus(/reject|declin|cancel|closed|denied/i.test(m) ? "The request was declined in the wallet." : m.slice(0, 240), true);
      } finally { busy = false; btn.disabled = false; }
    });
  }
}
