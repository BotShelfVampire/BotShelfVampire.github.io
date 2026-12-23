// SwapRoute Pay on TON: payment links paid in TON.
// Non-custodial: the payer's own TON wallet signs one message batch with two plain TON transfers:
// 99.75% to the recipient and the 0.25% fee to the fixed fee address. No payload, no contract call.
// The fee and fee address are fixed here and never read from the URL.
// The messages are checked field by field before the wallet is asked to sign.
import { Address, Cell, TonConnectUI } from "./ton-sdk.bundle.js";

export const FEE_RECIPIENT = "UQBimKw2uQPOZYXFYHNL6pcT3NwtUiBKrsQCPayIhPoArNlV";
export const FEE_BPS = 25n;
const DEC = 9;

export function split(total) { const fee = total * FEE_BPS / 10000n; return { fee, recv: total - fee }; }
const rawOf = (a) => Address.parse(a).toRawString();
const friendly = (a) => Address.parse(a).toString({ bounceable: false, urlSafe: true });

export function isTonAddr(a) {
  if (typeof a !== "string" || !/^[EU]Q[A-Za-z0-9_-]{46}$/.test(a)) return false;
  try {
    const bin = atob(a.replace(/-/g, "+").replace(/_/g, "/"));
    if (bin.length !== 36 || (bin.charCodeAt(0) & 0x80)) return false; // reject testnet-only addresses
    const x = Address.parse(a);
    return x.workChain === 0 && !x.hash.every((v) => v === 0);
  } catch (e) { return false; }
}

export function fmt(n) {
  n = BigInt(n); const b = 10n ** BigInt(DEC);
  const f = (n % b).toString().padStart(DEC, "0").replace(/0+$/, "");
  return (n / b).toString() + (f ? "." + f : "");
}
export function toBase(amount) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split("."), frac = parts[1] || "";
  if (frac.length > DEC) return null;
  const v = BigInt(parts[0] || "0") * 10n ** BigInt(DEC) + BigInt((frac + "0".repeat(DEC)).slice(0, DEC) || "0");
  return v > 0n ? v : null;
}

// Builds the two messages and checks them before signing.
// Messages are sent non-bounceable, so a recipient wallet that is not deployed yet still receives the TON.
export function buildChecked(req, payer) {
  if (!isTonAddr(req.to)) throw new Error("This payment link has an invalid recipient.");
  const s = split(req.amt);
  if (s.fee <= 0n) throw new Error("Enter a larger amount.");
  const messages = [
    { address: friendly(req.to), amount: s.recv.toString() },
    { address: FEE_RECIPIENT, amount: s.fee.toString() },
  ];
  verifyMessages(messages, req, payer);
  return { messages, split: s };
}

export function verifyMessages(messages, req, payer) {
  const stop = (m) => { throw new Error(m + ", so the payment was stopped."); };
  if (!Array.isArray(messages) || messages.length !== 2) stop("The payment does not have exactly two transfers");
  const s = split(req.amt);
  const want = [
    { to: rawOf(req.to), amount: s.recv },
    { to: rawOf(FEE_RECIPIENT), amount: s.fee },
  ];
  messages.forEach((m, i) => {
    if (!m || typeof m !== "object") stop("A payment message is malformed");
    for (const k of Object.keys(m)) if (k !== "address" && k !== "amount") stop("A payment message has an unexpected field (" + k + ")");
    let a;
    try { a = Address.parse(String(m.address)); } catch (e) { stop("A payment address is invalid"); }
    if (a.workChain !== 0) stop("A payment address is not on the TON base chain");
    // Non-bounceable form only, so funds are not bounced back from a wallet that is not deployed.
    if (String(m.address) !== a.toString({ bounceable: false, urlSafe: true })) stop("A payment address is not in the non-bounceable form");
    if (a.toRawString() !== want[i].to) stop(i === 0 ? "The recipient does not match the payment link" : "The fee recipient does not match");
    if (!/^\d+$/.test(String(m.amount)) || BigInt(m.amount) !== want[i].amount) stop(i === 0 ? "The recipient amount is not 99.75%" : "The fee amount is not 0.25%");
    if (m.payload !== undefined || m.stateInit !== undefined) stop("A payment message is not a plain TON transfer");
  });
  if (BigInt(messages[0].amount) + BigInt(messages[1].amount) !== req.amt) stop("The payment amounts do not add up");
  if (s.fee !== req.amt * FEE_BPS / 10000n) stop("The fee is not 0.25%");
  if (payer && rawOf(payer) === rawOf(FEE_RECIPIENT)) stop("This wallet cannot pay this link");
  return true;
}

// If the wallet returns the signed batch, decode it and check the outgoing messages match.
export function verifySignedBoc(boc, req) {
  const cell = Cell.fromBase64(boc);
  const found = [];
  const walk = (c, depth) => {
    if (depth > 8) return;
    try {
      const s = c.beginParse();
      // CommonMsgInfo: int_msg_info$0 ihr_disabled bounce bounced src dest value ...
      if (s.remainingBits >= 1 + 1 + 1 + 1 && s.loadUint(1) === 0) {
        s.loadBit(); const bounce = s.loadBit(); s.loadBit();
        const src = s.loadMaybeAddress ? s.loadMaybeAddress() : null;
        const dest = s.loadAddress();
        const value = s.loadCoins();
        found.push({ dest: dest.toRawString(), value, bounce });
      }
    } catch (e) {}
    for (const r of c.refs) walk(r, depth + 1);
  };
  walk(cell, 0);
  return found;
}

// ---------------- checkout UI ----------------
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  if (qs.get("chain") === "ton" && qs.has("to")) initCheckout();

  function initCheckout() {
    const pstatus = (m, err) => { const el = $("p-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const cfstatus = (m, err) => { const el = $("cf-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const short = (x) => x ? x.slice(0, 6) + "\u2026" + x.slice(-4) : "";
    let req = null, tc = null, busy = false, done = false;
    const label = (qs.get("label") || "").slice(0, 60);

    const to = (qs.get("to") || "").trim(), tk = qs.get("token") || "";
    if (!isTonAddr(to) || tk !== "TON") { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    const any = qs.get("amount") === "any";
    const amt = any ? null : toBase(qs.get("amount"));
    if (!any && (!amt || split(amt).fee === 0n)) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to: friendly(to), token: tk, amt, any };
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
    $("p-chain").textContent = "TON";
    $("p-to").textContent = req.to;
    const show = () => {
      if (!req.amt) { $("p-amt").textContent = "TON"; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-pay").disabled = true; return; }
      const s = split(req.amt);
      $("p-amt").textContent = fmt(req.amt) + " TON";
      $("p-recv").textContent = fmt(s.recv) + " TON";
      $("p-fee").textContent = fmt(s.fee) + " TON";
      $("p-pay").disabled = done;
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
      if (!req.amt || done) return pstatus("Enter the amount you want to pay.", true);
      const s = split(req.amt);
      $("cf-pay").textContent = fmt(req.amt) + " TON";
      $("cf-chain").textContent = "TON";
      $("cf-to").textContent = req.to;
      $("cf-recv").textContent = fmt(s.recv) + " TON";
      $("cf-fee").textContent = fmt(s.fee) + " TON";
      $("cf-feeto").textContent = FEE_RECIPIENT;
      cfstatus(""); $("p-modal").hidden = false;
    });
    $("cf-back").addEventListener("click", () => { $("p-modal").hidden = true; });

    function getTonConnect() {
      if (!tc) {
        let root = $("tonconnect");
        if (!root) { root = document.createElement("div"); root.id = "tonconnect"; document.body.appendChild(root); }
        tc = new TonConnectUI({ manifestUrl: new URL("../ton/tonconnect-manifest.json", location.href).toString(), buttonRootId: "tonconnect" });
        tc.uiOptions = { language: "en" };
      }
      return tc;
    }
    async function connect() {
      const t = getTonConnect();
      if (t.connected && t.account) return t.account;
      cfstatus("Connect your TON wallet\u2026");
      await t.openModal();
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { unsub(); reject(new Error("The wallet was not connected.")); }, 180000);
        const unsub = t.onStatusChange((w) => { if (w) { clearTimeout(timer); unsub(); resolve(); } }, () => { clearTimeout(timer); unsub(); reject(new Error("The wallet was not connected.")); });
        const onClose = t.onModalStateChange((st) => { if (st.status === "closed" && !t.connected) { clearTimeout(timer); unsub(); onClose(); reject(new Error("The wallet was not connected.")); } });
      });
      if (!t.account) throw new Error("The wallet did not share an account.");
      return t.account;
    }

    function showReceipt(payer, statusText) {
      const box = $("p-receipt"); if (!box || !req || !req.amt) return;
      const s = split(req.amt);
      const lines = [
        ["Status", statusText],
        ["Amount paid", fmt(req.amt) + " TON"],
        ["Recipient received", fmt(s.recv) + " TON"],
        ["Fee (0.25%)", fmt(s.fee) + " TON"],
        ["Network", "TON"],
        ["Recipient", req.to],
      ];
      if (payer) lines.push(["Paid from", payer]);
      if (label) lines.push(["Label", label]);
      lines.push(["Time", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"]);
      box.textContent = "";
      const h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
      const det = document.createElement("div"); det.className = "cdetails";
      for (const [k, v] of lines) {
        const row = document.createElement("div"); row.className = "crow";
        const a = document.createElement("span"); a.textContent = k; row.appendChild(a);
        const b = document.createElement("span"); b.className = "mono"; b.textContent = v; row.appendChild(b);
        det.appendChild(row);
      }
      box.appendChild(det);
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn ghost"; btn.textContent = "Copy receipt";
      btn.addEventListener("click", () => {
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText("SwapRoute Pay receipt\n" + lines.map(([k, v]) => k + ": " + v).join("\n")).then(() => { btn.textContent = "Copied"; setTimeout(() => { btn.textContent = "Copy receipt"; }, 1500); }).catch(() => {});
      });
      box.appendChild(btn);
      const note = document.createElement("p"); note.className = "note";
      note.textContent = "Keep this receipt or send it to the recipient as proof of payment. The recipient can check the incoming transfer in their TON wallet.";
      box.appendChild(note);
      box.hidden = false;
    }

    $("cf-confirm").addEventListener("click", async () => {
      if (!req || !req.amt || busy || done) return;
      const btn = $("cf-confirm"); btn.disabled = true; busy = true;
      try {
        const acc = await connect();
        if (String(acc.chain) !== "-239") throw new Error("Switch your TON wallet to mainnet.");
        const payer = friendly(acc.address);
        $("p-wallet").textContent = short(payer);
        cfstatus("Preparing the payment and checking it\u2026");
        const plan = buildChecked(req, payer);
        verifyMessages(plan.messages, req, payer);
        cfstatus("Approve the payment in your wallet\u2026");
        const res = await getTonConnect().sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 300, network: "-239", from: acc.address, messages: plan.messages });
        done = true; $("p-modal").hidden = true;
        let statusText = "Signed and sent by your wallet";
        if (res && res.boc) {
          try {
            const found = verifySignedBoc(res.boc, req);
            const s = split(req.amt);
            const okRecv = found.some((f) => f.dest === rawOf(req.to) && f.value === s.recv);
            const okFee = found.some((f) => f.dest === rawOf(FEE_RECIPIENT) && f.value === s.fee);
            if (okRecv && okFee) statusText = "Signed and sent by your wallet (both transfers found in the signed message)";
          } catch (e) {}
        }
        const el = $("p-status"); el.className = "status"; el.textContent = "Payment sent. " + statusText + ".";
        $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
        showReceipt(payer, statusText);
      } catch (e) {
        const m = e && e.message ? e.message : String(e);
        cfstatus(/reject|declin|cancel|closed|not connected/i.test(m) ? "The request was declined in the wallet." : m.slice(0, 240), true);
      } finally { busy = false; btn.disabled = false; }
    });
  }
}
