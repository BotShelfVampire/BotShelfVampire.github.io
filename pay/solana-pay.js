// SwapRoute Pay on Solana: payment links and gift links paid in SOL or Solana USDC.
// Non-custodial: the payer's own Solana wallet signs one transaction that sends 99.75% to the
// recipient and the 0.25% fee to the fixed fee address. Only plain transfers are used; no token
// approval or delegate is ever requested. The fee and fee address are fixed here, never read from the URL.
// The serialized transaction is decoded and checked instruction by instruction, then simulated,
// before the wallet is asked to sign.
// Legacy transaction encoding and decoding, written here so the bytes that are checked are exactly the bytes sent.
const PublicKey = {
  isOnCurve(bytes) {
    const P = (1n << 255n) - 19n;
    const d = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
    let y = 0n;
    for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(bytes[i]);
    y &= (1n << 255n) - 1n;
    if (y >= P) return false;
    const mod = (a) => ((a % P) + P) % P;
    const pow = (b, e) => { let r = 1n; b = mod(b); while (e > 0n) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n; } return r; };
    const u = mod(y * y - 1n), v = mod(d * y * y + 1n);
    const x2 = mod(u * pow(v, P - 2n));
    if (x2 === 0n) return true;
    return pow(x2, (P - 1n) / 2n) === 1n;
  },
};

export const FEE_RECIPIENT = "27f9r4obVczWnFMiUxq34jMN5eve5CuNTWYhY7EyCQsR";
export const FEE_BPS = 25n;
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const RPC = "https://solana-rpc.publicnode.com";
const DECIMALS = { SOL: 9, USDC: 6 };

export function split(total) { const fee = total * FEE_BPS / 10000n; return { fee, recv: total - fee }; }

export async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!r.ok) throw new Error("The Solana network could not be reached. Please try again.");
  const j = await r.json();
  if (j.error) throw new Error("The Solana network returned an error. Please try again.");
  return j.result;
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function b58decode(s) {
  let n = 0n;
  for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error("bad base58"); n = n * 58n + BigInt(i); }
  const out = [];
  while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c === "1") out.unshift(0); else break; }
  return Uint8Array.from(out);
}
export function b58encode(bytes) {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}
export function isSolAddr(s) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || "")) return false;
  try { return b58decode(s).length === 32 && s !== SYSTEM_PROGRAM; } catch (e) { return false; }
}

// Associated token account of (owner, USDC mint) under the SPL Token program.
export async function ataFor(owner) {
  const seeds = [b58decode(owner), b58decode(TOKEN_PROGRAM), b58decode(USDC_MINT)];
  const prog = b58decode(ATA_PROGRAM);
  const tail = new TextEncoder().encode("ProgramDerivedAddress");
  for (let bump = 255; bump >= 0; bump--) {
    const parts = [...seeds, Uint8Array.of(bump), prog, tail];
    const len = parts.reduce((n, p) => n + p.length, 0);
    const buf = new Uint8Array(len); let o = 0;
    for (const p of parts) { buf.set(p, o); o += p.length; }
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
    if (!PublicKey.isOnCurve(h)) return b58encode(h);
  }
  throw new Error("Could not derive the token account.");
}

function u64le(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v), true); return b; }
function meta(addr, isSigner, isWritable) { return { pubkey: addr, isSigner, isWritable }; }
function solTransferIx(from, to, lamports) {
  const data = new Uint8Array(12); const dv = new DataView(data.buffer); dv.setUint32(0, 2, true); dv.setBigUint64(4, BigInt(lamports), true);
  return { programId: SYSTEM_PROGRAM, keys: [meta(from, true, true), meta(to, false, true)], data };
}
function shortvec(n) { const out = []; for (;;) { const b = n & 0x7f; n >>= 7; if (n) out.push(b | 0x80); else { out.push(b); return out; } } }
// Builds a legacy transaction with one empty signature slot for the payer.
export function buildLegacy(payer, blockhash, ixs) {
  const flags = new Map();
  const add = (k, signer, writable) => { const f = flags.get(k) || { signer: false, writable: false }; f.signer = f.signer || signer; f.writable = f.writable || writable; flags.set(k, f); };
  add(payer, true, true);
  for (const ix of ixs) for (const k of ix.keys) add(k.pubkey, k.isSigner, k.isWritable);
  for (const ix of ixs) add(ix.programId, false, false);
  const keys = Array.from(flags.keys());
  const grp = (f) => keys.filter((k) => f(flags.get(k)));
  const order = [...grp((x) => x.signer && x.writable), ...grp((x) => x.signer && !x.writable), ...grp((x) => !x.signer && x.writable), ...grp((x) => !x.signer && !x.writable)];
  const nSig = order.filter((k) => flags.get(k).signer).length;
  const nRoSigned = order.filter((k) => flags.get(k).signer && !flags.get(k).writable).length;
  const nRoUnsigned = order.filter((k) => !flags.get(k).signer && !flags.get(k).writable).length;
  if (order[0] !== payer) throw new Error("payer order");
  const out = [];
  out.push(...shortvec(nSig)); for (let i = 0; i < nSig * 64; i++) out.push(0);
  out.push(nSig, nRoSigned, nRoUnsigned);
  out.push(...shortvec(order.length)); for (const k of order) out.push(...b58decode(k));
  out.push(...b58decode(blockhash));
  out.push(...shortvec(ixs.length));
  for (const ix of ixs) {
    out.push(order.indexOf(ix.programId));
    out.push(...shortvec(ix.keys.length)); for (const k of ix.keys) out.push(order.indexOf(k.pubkey));
    out.push(...shortvec(ix.data.length)); out.push(...ix.data);
  }
  return Uint8Array.from(out);
}
// Decodes a legacy transaction. Rejects versioned messages and malformed data.
export function decodeLegacy(bytes) {
  let o = 0;
  const rd = () => { if (o >= bytes.length) throw new Error("truncated"); return bytes[o++]; };
  const sv = () => { let n = 0, sh = 0; for (;;) { const b = rd(); n |= (b & 0x7f) << sh; if (!(b & 0x80)) return n; sh += 7; if (sh > 21) throw new Error("bad length"); } };
  const take = (n) => { if (o + n > bytes.length) throw new Error("truncated"); const r = bytes.slice(o, o + n); o += n; return r; };
  const nSig = sv(); for (let i = 0; i < nSig; i++) take(64);
  const h0 = rd(); if (h0 & 0x80) throw new Error("versioned");
  const header = { numRequiredSignatures: h0, numReadonlySignedAccounts: rd(), numReadonlyUnsignedAccounts: rd() };
  const nAcc = sv(); const accounts = []; for (let i = 0; i < nAcc; i++) accounts.push(b58encode(take(32)));
  const blockhash = b58encode(take(32));
  const nIx = sv(); const instructions = [];
  for (let i = 0; i < nIx; i++) {
    const pi = rd(); const na = sv(); const idx = Array.from(take(na)); const dl = sv(); const data = take(dl);
    if (pi >= accounts.length || idx.some((x) => x >= accounts.length)) throw new Error("bad index");
    const keys = idx.map((x) => {
      const signer = x < header.numRequiredSignatures;
      const writable = signer ? x < header.numRequiredSignatures - header.numReadonlySignedAccounts : x < accounts.length - header.numReadonlyUnsignedAccounts;
      return { pubkey: accounts[x], isSigner: signer, isWritable: writable };
    });
    instructions.push({ programId: accounts[pi], keys, data });
  }
  if (o !== bytes.length) throw new Error("extra bytes");
  return { nSig, header, accounts, blockhash, instructions, feePayer: accounts[0] };
}

// Associated Token Account program: CreateIdempotent (discriminator 1).
function createAtaIdempotentIx(payer, ata, owner) {
  return ({
    programId: ATA_PROGRAM,
    keys: [meta(payer, true, true), meta(ata, false, true), meta(owner, false, false), meta(USDC_MINT, false, false), meta(SYSTEM_PROGRAM, false, false), meta(TOKEN_PROGRAM, false, false)],
    data: Uint8Array.of(1),
  });
}
// SPL Token: TransferChecked (discriminator 12) with 6 decimals.
function transferCheckedIx(source, dest, owner, amount) {
  const data = new Uint8Array(10); data[0] = 12; data.set(u64le(amount), 1); data[9] = 6;
  return ({
    programId: TOKEN_PROGRAM,
    keys: [meta(source, false, true), meta(USDC_MINT, false, false), meta(dest, false, true), meta(owner, true, false)],
    data,
  });
}

async function accountInfo(addr) {
  const r = await rpc("getAccountInfo", [addr, { encoding: "jsonParsed", commitment: "confirmed" }]);
  return r && r.value ? r.value : null;
}
function tokenAcctState(info, ownerExpected) {
  if (!info) return { exists: false };
  const p = info.data && info.data.parsed;
  if (info.owner !== TOKEN_PROGRAM || !p || p.type !== "account") throw new Error("A token account address is occupied by something else, so the payment was stopped.");
  const i = p.info;
  if (i.mint !== USDC_MINT || i.owner !== ownerExpected) throw new Error("A token account does not match its owner, so the payment was stopped.");
  if (i.state === "frozen") throw new Error("A USDC token account is frozen, so the payment was stopped.");
  return { exists: true, amount: BigInt(i.tokenAmount.amount) };
}

// Reads chain state and plans the exact instructions.
// req: { to, token: "SOL"|"USDC", amt }  payer: base58
export async function planPayment(req, payer) {
  const s = split(req.amt);
  if (s.fee <= 0n || s.recv + s.fee !== req.amt) throw new Error("Enter a larger amount.");
  const rent0 = BigInt(await rpc("getMinimumBalanceForRentExemption", [0]));
  const bh = await rpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const blockhash = bh.value.blockhash;
  const ixs = []; const expect = [];
  const notes = [];
  if (req.token === "SOL") {
    const [rec, fee, pay] = await Promise.all([accountInfo(req.to), accountInfo(FEE_RECIPIENT), accountInfo(payer)]);
    if (rec && (rec.owner !== SYSTEM_PROGRAM || rec.executable)) throw new Error("The recipient address is not a normal Solana wallet, so the payment was stopped.");
    if (fee && (fee.owner !== SYSTEM_PROGRAM || fee.executable)) throw new Error("The fee address cannot receive SOL right now.");
    if (!rec && s.recv < rent0) throw new Error("The recipient wallet is new, so it must receive at least " + fmt(rent0, 9) + " SOL. Pay a larger amount.");
    // An account that does not exist yet must end up rent-exempt. An existing account must not be left below rent-exempt with a nonzero balance.
    const feeAfter = BigInt(fee ? fee.lamports : 0) + s.fee;
    if (feeAfter < rent0) throw new Error("This amount is too small for the first fee payment on Solana. Pay at least " + fmt((rent0 - BigInt(fee ? fee.lamports : 0)) * 10000n / FEE_BPS + 1n, 9) + " SOL.");
    const bal = BigInt(pay ? pay.lamports : 0);
    if (bal < req.amt + 10000n) throw new Error("Not enough SOL in this wallet for the payment and the network fee.");
    ixs.push(solTransferIx(payer, req.to, s.recv));
    ixs.push(solTransferIx(payer, FEE_RECIPIENT, s.fee));
    expect.push({ kind: "sol", from: payer, to: req.to, amount: s.recv });
    expect.push({ kind: "sol", from: payer, to: FEE_RECIPIENT, amount: s.fee });
  } else if (req.token === "USDC") {
    const [srcAta, recAta, feeAta] = await Promise.all([ataFor(payer), ataFor(req.to), ataFor(FEE_RECIPIENT)]);
    const [srcI, recI, feeI] = await Promise.all([accountInfo(srcAta), accountInfo(recAta), accountInfo(feeAta)]);
    const src = tokenAcctState(srcI, payer);
    if (!src.exists || src.amount < req.amt) throw new Error("Not enough USDC in this wallet on Solana.");
    const rec = req.to === payer ? src : tokenAcctState(recI, req.to);
    const fee = feeAta === srcAta ? src : tokenAcctState(feeI, FEE_RECIPIENT);
    if (!rec.exists && req.to !== payer) {
      ixs.push(createAtaIdempotentIx(payer, recAta, req.to));
      expect.push({ kind: "createAta", payer, ata: recAta, owner: req.to });
      notes.push("Creates the recipient's USDC account (network rent paid by you).");
    }
    if (!fee.exists && FEE_RECIPIENT !== payer && feeAta !== recAta) {
      ixs.push(createAtaIdempotentIx(payer, feeAta, FEE_RECIPIENT));
      expect.push({ kind: "createAta", payer, ata: feeAta, owner: FEE_RECIPIENT });
    }
    ixs.push(transferCheckedIx(srcAta, recAta, payer, s.recv));
    ixs.push(transferCheckedIx(srcAta, feeAta, payer, s.fee));
    expect.push({ kind: "spl", source: srcAta, dest: recAta, owner: payer, amount: s.recv });
    expect.push({ kind: "spl", source: srcAta, dest: feeAta, owner: payer, amount: s.fee });
  } else throw new Error("Unsupported token.");
  const bytes = buildLegacy(payer, blockhash, ixs);
  if (bytes.length > 1232) throw new Error("The transaction is too large.");
  await verifyBytes(bytes, payer, expect, req.token === "USDC" ? expect.filter((e) => e.kind === "spl").slice(-1)[0].dest : undefined);
  return { bytes, expect, split: s, notes, blockhash, feeAta: req.token === "USDC" ? expect.filter((e) => e.kind === "spl").slice(-1)[0].dest : undefined };
}

// Decodes the serialized transaction and checks it matches the expected instruction list exactly.
export async function verifyBytes(bytes, payer, expect, expectFeeAta) {
  let d;
  try { d = decodeLegacy(bytes); } catch (e) { throw new Error("The transaction could not be decoded, so the payment was stopped."); }
  const h = d.header;
  if (d.nSig !== 1 || h.numRequiredSignatures !== 1 || d.feePayer !== payer) throw new Error("The transaction asks for an unexpected signer, so the payment was stopped.");
  if (d.instructions.length !== expect.length) throw new Error("The transaction has unexpected instructions, so the payment was stopped.");
  const allowed = new Set([payer, SYSTEM_PROGRAM, TOKEN_PROGRAM, ATA_PROGRAM, USDC_MINT, FEE_RECIPIENT]);
  d.instructions.forEach((ix, n) => {
    const e = expect[n];
    const prog = ix.programId;
    const keys = ix.keys.map((k) => [k.pubkey, !!k.isSigner, !!k.isWritable]);
    const data = Uint8Array.from(ix.data);
    const same = (a, b) => a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1] && x[2] === b[i][2]);
    let ok = false;
    if (e.kind === "sol") {
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      ok = prog === SYSTEM_PROGRAM && data.length === 12 && dv.getUint32(0, true) === 2 && dv.getBigUint64(4, true) === e.amount
        && same(keys, [[e.from, true, true], [e.to, false, true]]) && e.from === payer;
    } else if (e.kind === "spl") {
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      ok = prog === TOKEN_PROGRAM && data.length === 10 && data[0] === 12 && dv.getBigUint64(1, true) === e.amount && data[9] === 6
        && same(keys, [[e.source, false, true], [USDC_MINT, false, false], [e.dest, false, true], [e.owner, true, true]]) && e.owner === payer;
    } else if (e.kind === "createAta") {
      ok = prog === ATA_PROGRAM && data.length === 1 && data[0] === 1
        && same(keys, [[e.payer, true, true], [e.ata, false, true], [e.owner, false, false], [USDC_MINT, false, false], [SYSTEM_PROGRAM, false, false], [TOKEN_PROGRAM, false, false]]) && e.payer === payer;
    }
    if (!ok) throw new Error("The transaction does not match the payment shown, so the payment was stopped.");
    for (const k of keys) if (k[1] && k[0] !== payer) throw new Error("Unexpected signer, so the payment was stopped.");
    allowed.add(e.to); allowed.add(e.dest); allowed.add(e.ata); allowed.add(e.owner); allowed.add(e.source);
  });
  for (const k of d.accounts) if (!allowed.has(k)) throw new Error("The transaction mentions an unexpected account, so the payment was stopped.");
  // The last two instructions must be the recipient payment, then the 0.25% fee payment to the fixed fee address.
  const tail = expect.slice(-2);
  if (expect.length < 2 || (tail[0].kind !== "sol" && tail[0].kind !== "spl") || tail[0].kind !== tail[1].kind) throw new Error("The payment transfers are missing, so the payment was stopped.");
  const total = tail[0].amount + tail[1].amount;
  if (tail[1].amount !== total * FEE_BPS / 10000n || tail[0].amount !== total - tail[1].amount) throw new Error("The payment split is not 99.75% / 0.25%, so the payment was stopped.");
  const feeTargetOk = tail[1].kind === "sol" ? tail[1].to === FEE_RECIPIENT : tail[1].dest === expectFeeAta;
  if (!feeTargetOk) throw new Error("The fee transfer is missing, so the payment was stopped.");
  return true;
}

export async function simulate(bytes) {
  let b64 = ""; const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) b64 += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  const r = await rpc("simulateTransaction", [btoa(b64), { encoding: "base64", sigVerify: false, commitment: "confirmed" }]);
  if (!r || !r.value) throw new Error("The payment could not be simulated, so it was stopped.");
  if (r.value.err) throw new Error("The Solana network rejected a test run of this payment, so nothing was sent. Check your balance and try again.");
  return r.value;
}

export function fmt(raw, dec) {
  const v = BigInt(raw), b = 10n ** BigInt(dec);
  const f = (v % b).toString().padStart(dec, "0").replace(/0+$/, "");
  return (v / b).toString() + (f ? "." + f : "");
}
export function toBase(amount, dec) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split("."), frac = parts[1] || "";
  if (frac.length > dec) return null;
  const v = BigInt(parts[0] || "0") * (10n ** BigInt(dec)) + BigInt(frac.padEnd(dec, "0") || "0");
  return v > 0n ? v : null;
}

// ---------------- checkout UI ----------------
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  if (qs.get("chain") === "solana" && qs.has("to")) initCheckout();

  function initCheckout() {
    const pstatus = (m, err) => { const el = $("p-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const cfstatus = (m, err) => { const el = $("cf-status"); el.textContent = m || ""; el.className = err ? "status err" : "status"; };
    const short = (x) => x ? x.slice(0, 6) + "\u2026" + x.slice(-4) : "";
    let req = null, wallet = null, account = null, busy = false, done = false;
    const wallets = new Map();
    const addWallets = (list) => { for (const w of list) { if (!w || !w.features) continue; if (!(w.chains || []).some((c) => String(c).startsWith("solana:"))) continue; if (!w.features["standard:connect"] || !w.features["solana:signAndSendTransaction"]) continue; wallets.set(w.name, w); } };
    try {
      window.addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail.register({ register: (...ws) => addWallets(ws) }); } catch (_) {} });
      window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register: (...ws) => addWallets(ws) } }));
    } catch (_) {}

    const to = (qs.get("to") || "").trim(), tk = qs.get("token") || "";
    const dec = DECIMALS[tk];
    if (!isSolAddr(to) || !dec) { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    const any = qs.get("amount") === "any";
    const amt = any ? null : toBase(qs.get("amount"), dec);
    if (!any && (!amt || split(amt).fee === 0n)) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to, token: tk, dec, amt, any };
    const label = (qs.get("label") || "").slice(0, 60);
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
    $("p-chain").textContent = "Solana";
    $("p-to").textContent = to;
    const show = () => {
      if (!req.amt) { $("p-amt").textContent = tk; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-pay").disabled = true; return; }
      const s = split(req.amt);
      $("p-amt").textContent = fmt(req.amt, dec) + " " + tk;
      $("p-recv").textContent = fmt(s.recv, dec) + " " + tk;
      $("p-fee").textContent = fmt(s.fee, dec) + " " + tk;
      $("p-pay").disabled = done;
    };
    if (any) {
      $("p-any").hidden = false;
      $("p-any-amt").addEventListener("input", () => {
        if (done) return;
        const x = toBase($("p-any-amt").value, dec);
        req.amt = x && split(x).fee > 0n ? x : null;
        show();
      });
    }
    show();
    if ($("p-leftover")) $("p-leftover").hidden = true;

    // Receipt: a clear summary the payer can copy or keep after the payment.
    function showReceipt(payer, sig, statusText) {
      const box = $("p-receipt"); if (!box || !req || !req.amt) return;
      const sp = split(req.amt);
      const lines = [
        ["Status", statusText],
        ["Amount paid", fmt(req.amt, dec) + " " + tk],
        ["Recipient received", fmt(sp.recv, dec) + " " + tk],
        ["Fee (0.25%)", fmt(sp.fee, dec) + " " + tk],
        ["Network", "Solana"],
        ["Recipient", req.to],
      ];
      if (payer) lines.push(["Paid from", payer]);
      if (label) lines.push(["Label", label]);
      lines.push(["Time", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"]);
      if (sig) lines.push(["Transaction", sig]);
      box.textContent = "";
      const h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
      const det = document.createElement("div"); det.className = "cdetails";
      for (const [k, v] of lines) {
        const row = document.createElement("div"); row.className = "crow";
        const a = document.createElement("span"); a.textContent = k; row.appendChild(a);
        let b;
        if (k === "Transaction") { b = document.createElement("a"); b.href = "https://solscan.io/tx/" + v; b.target = "_blank"; b.rel = "noopener noreferrer"; }
        else b = document.createElement("span");
        b.className = "mono"; b.textContent = v; row.appendChild(b);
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
      note.textContent = "Keep this receipt or send it to the recipient as proof of payment. The transaction link shows the payment on Solscan.";
      box.appendChild(note);
      box.hidden = false;
    }
    async function waitConfirmed(sig) {
      for (let i = 0; i < 40; i++) {
        try {
          const r = await rpc("getSignatureStatuses", [[sig], { searchTransactionHistory: true }]);
          const v = r && r.value && r.value[0];
          if (v && v.err) return "Failed on Solana. Check the transaction before paying again.";
          if (v && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) return "Confirmed on Solana";
        } catch (e) {}
        await new Promise((res) => setTimeout(res, 2500));
      }
      return "Submitted to Solana (confirmation not seen yet; check the transaction link)";
    }

    $("p-pay").addEventListener("click", () => {
      if (!req.amt || done) return pstatus("Enter the amount you want to pay.", true);
      const s = split(req.amt);
      $("cf-pay").textContent = fmt(req.amt, dec) + " " + tk;
      $("cf-chain").textContent = "Solana";
      $("cf-to").textContent = req.to;
      $("cf-recv").textContent = fmt(s.recv, dec) + " " + tk;
      $("cf-fee").textContent = fmt(s.fee, dec) + " " + tk;
      $("cf-feeto").textContent = FEE_RECIPIENT;
      cfstatus(""); $("p-modal").hidden = false;
    });
    $("cf-back").addEventListener("click", () => { $("p-modal").hidden = true; });

    const walletBox = () => {
      let b = $("cf-wallets");
      if (!b) { b = document.createElement("div"); b.id = "cf-wallets"; $("cf-status").insertAdjacentElement("afterend", b); }
      return b;
    };
    function pickWallet() {
      const list = Array.from(wallets.values());
      if (!list.length) throw new Error("No Solana wallet found in this browser. Open this link in a Solana wallet app or install a Solana wallet extension.");
      if (list.length === 1) return Promise.resolve(list[0]);
      return new Promise((resolve) => {
        const box = walletBox(); box.textContent = "";
        cfstatus("Choose your Solana wallet.");
        for (const w of list) {
          const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost"; b.textContent = w.name; b.style.marginRight = "8px";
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
      const acc = accs.find((x) => (x.chains || []).includes("solana:mainnet")) || accs[0];
      if (!acc || !isSolAddr(acc.address)) throw new Error("The wallet did not share a valid Solana account.");
      wallet = w; account = acc; $("p-wallet").textContent = short(account.address);
    }

    $("cf-confirm").addEventListener("click", async () => {
      if (!req || !req.amt || busy || done) return;
      const btn = $("cf-confirm"); btn.disabled = true; busy = true;
      try {
        cfstatus(account ? "" : "Connect your Solana wallet\u2026");
        await connect();
        const payer = account.address;
        cfstatus("Preparing the transaction and checking it\u2026");
        const plan = await planPayment(req, payer);
        await verifyBytes(plan.bytes, payer, plan.expect, plan.feeAta);
        await simulate(plan.bytes);
        await verifyBytes(plan.bytes, payer, plan.expect, plan.feeAta);
        cfstatus("Approve the payment in your wallet\u2026" + (plan.notes.length ? " " + plan.notes.join(" ") : ""));
        const chain = (account.chains || []).includes("solana:mainnet") ? "solana:mainnet" : (account.chains || [])[0];
        const res = await wallet.features["solana:signAndSendTransaction"].signAndSendTransaction({ transaction: plan.bytes, account, chain, options: { preflightCommitment: "confirmed" } });
        const s0 = res && res[0] && res[0].signature;
        const sig = s0 ? (typeof s0 === "string" ? s0 : b58encode(s0)) : null;
        done = true; $("p-modal").hidden = true;
        const el = $("p-status"); el.className = "status"; el.textContent = "Payment submitted. ";
        const sigOk = sig && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig);
        if (sigOk) { const x = document.createElement("a"); x.href = "https://solscan.io/tx/" + sig; x.target = "_blank"; x.rel = "noopener noreferrer"; x.textContent = sig; el.appendChild(x); }
        $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
        showReceipt(payer, sigOk ? sig : null, "Submitted to Solana (waiting for confirmation)");
        if (sigOk) waitConfirmed(sig).then((st) => { showReceipt(payer, sig, st); }).catch(() => {});
      } catch (e) {
        const m = e && e.message ? e.message : String(e);
        cfstatus(/reject|declin|cancel/i.test(m) ? "The request was declined in the wallet." : m.slice(0, 240), true);
      } finally { busy = false; btn.disabled = false; }
    });
  }
}
