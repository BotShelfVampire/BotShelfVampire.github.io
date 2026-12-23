// SwapRoute Solana swap panel. Routes through the public Jupiter swap API (lite-api).
// Non-custodial: the swap transaction comes from Jupiter, the 0.25% fee transfer is appended in the browser,
// and only the user's own Solana wallet signs and sends it.
// One click on "Swap" fetches a quote and opens one confirmation screen; only
// "Confirm swap" asks the wallet to connect, rebuilds the transaction for that wallet, checks it, and then asks to sign.
// The fee (0.25%, paid in native SOL) and its recipient are fixed here and never read from the URL, cookies or storage.
import { VersionedTransaction, TransactionMessage, PublicKey, SystemProgram } from "./solana-sdk.bundle.js";

const FEE_RECIPIENT = "27f9r4obVczWnFMiUxq34jMN5eve5CuNTWYhY7EyCQsR";
const FEE_BPS = 25n; // 0.25%
const SOL = "So11111111111111111111111111111111111111112";
const JUP = "https://lite-api.jup.ag/swap/v1";
const RPC = "https://solana-rpc.publicnode.com";
const JUPITER_PROGRAM = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const SLIPPAGE_BPS = 100;
const TOKENS = {
  SOL: [SOL, 9],
  USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6],
  USDT: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", 6],
  JitoSOL: ["J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", 9],
  JUP: ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", 6],
  BONK: ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", 5],
  WIF: ["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", 6],
  PYTH: ["HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", 6],
  RAY: ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", 6],
  JTO: ["jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", 9],
  cbBTC: ["cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", 8],
};
const PLACEHOLDER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const $ = (id) => document.getElementById(id);

let last = null, busy = false;
let wallet = null, account = null;
const wallets = new Map();

function addWallets(list) {
  for (const w of list) {
    if (!w || !w.features) continue;
    const chains = w.chains || [];
    if (!chains.some((c) => String(c).startsWith("solana:"))) continue;
    if (!w.features["standard:connect"] || !w.features["solana:signAndSendTransaction"]) continue;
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
function fmt(lamports) { const n = BigInt(lamports); const s = (n / 1000000000n).toString() + "." + (n % 1000000000n).toString().padStart(9, "0"); return s.replace(/\.?0+$/, "") || "0"; }
function fmtTok(raw, dec) { const n = BigInt(raw); const b = 10n ** BigInt(dec); const s = (n / b).toString() + "." + (n % b).toString().padStart(dec, "0"); return s.replace(/\.?0+$/, "") || "0"; }

const names = Object.keys(TOKENS);
for (const [id, def] of [["sw-ft", "SOL"], ["sw-tt", "USDC"]]) {
  const sel = $(id);
  for (const t of names) { const o = document.createElement("option"); o.value = t; o.textContent = t; sel.appendChild(o); }
  sel.value = def;
}
function closeModal() { $("sw-modal").hidden = true; }
function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
["sw-ft", "sw-tt", "sw-amt"].forEach((id) => $(id).addEventListener("change", reset));
$("sw-ft").addEventListener("change", () => { if ($("sw-ft").value === $("sw-tt").value) $("sw-tt").value = names.find((n) => n !== $("sw-ft").value); });
$("sw-tt").addEventListener("change", () => { if ($("sw-ft").value === $("sw-tt").value) $("sw-ft").value = names.find((n) => n !== $("sw-tt").value); });

function toBase(amount, dec) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split("."), frac = (parts[1] || "");
  if (frac.length > dec) return null;
  const v = BigInt(parts[0] || "0") * 10n ** BigInt(dec) + BigInt(frac.padEnd(dec, "0") || "0");
  return v > 0n ? v : null;
}

async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!r.ok) throw new Error("The Solana network could not be reached. Please try again.");
  const j = await r.json();
  if (j.error) throw new Error("The Solana network returned an error. Please try again.");
  return j.result;
}

async function feeRecipientState() {
  const [info, rent] = await Promise.all([
    rpc("getAccountInfo", [FEE_RECIPIENT, { encoding: "base64" }]),
    rpc("getMinimumBalanceForRentExemption", [0]),
  ]);
  const v = info && info.value;
  return { exists: !!v, lamports: v ? BigInt(v.lamports) : 0n, owner: v ? v.owner : null, rentMin: BigInt(rent) };
}

async function jupQuote(inMint, outMint, amount) {
  const p = new URLSearchParams({ inputMint: inMint, outputMint: outMint, amount: amount.toString(), slippageBps: String(SLIPPAGE_BPS), swapMode: "ExactIn" });
  const r = await fetch(JUP + "/quote?" + p.toString());
  if (r.status === 429) throw new Error("The quote service is busy. Please try again in a minute.");
  if (!r.ok) throw new Error("No route found for this pair and amount.");
  const q = await r.json();
  if (!q || !q.outAmount || q.inputMint !== inMint || q.outputMint !== outMint || String(q.inAmount) !== amount.toString()) throw new Error("No route found for this pair and amount.");
  if (q.platformFee) throw new Error("The route includes an unexpected platform fee.");
  return q;
}

// Works out the amounts. SOL in: the fee is 0.25% of the entered SOL and is taken out of it before the swap.
// SOL out: the fee is 0.25% of the minimum SOL output and is paid from the SOL received.
async function plan(f, t, amount) {
  const inMint = TOKENS[f][0], outMint = TOKENS[t][0];
  if ((inMint === SOL) === (outMint === SOL)) throw new Error("Choose SOL on one side of the swap.");
  let swapIn, fee, q;
  if (inMint === SOL) {
    fee = amount * FEE_BPS / 10000n;
    swapIn = amount - fee;
    if (swapIn <= 0n) throw new Error("Enter a larger amount.");
    q = await jupQuote(inMint, outMint, swapIn);
  } else {
    swapIn = amount;
    q = await jupQuote(inMint, outMint, swapIn);
    fee = BigInt(q.otherAmountThreshold) * FEE_BPS / 10000n;
  }
  if (fee <= 0n) throw new Error("Enter a larger amount.");
  const st = await feeRecipientState();
  if (st.exists && st.owner !== SYSTEM_PROGRAM) throw new Error("The fee recipient cannot receive SOL right now.");
  if (st.lamports + fee < st.rentMin) {
    const needSol = inMint === SOL ? (st.rentMin - st.lamports) * 10000n / FEE_BPS + 1n : null;
    throw new Error("This amount is too small for the first fee payment on Solana. " + (needSol ? "Swap at least " + fmt(needSol) + " SOL." : "Swap a larger amount."));
  }
  return { f, t, amount, inMint, outMint, swapIn, fee, q };
}

async function loadLuts(msg) {
  const luts = [];
  for (const l of msg.addressTableLookups) {
    const info = await rpc("getAccountInfo", [l.accountKey.toBase58(), { encoding: "jsonParsed" }]);
    const addrs = info && info.value && info.value.data && info.value.data.parsed && info.value.data.parsed.info && info.value.data.parsed.info.addresses;
    if (!addrs) throw new Error("The route's address table could not be read.");
    luts.push(new AddressLookupTableAccount({ key: l.accountKey, state: { addresses: addrs.map((a) => new PublicKey(a)), deactivationSlot: 0xffffffffffffffffn, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0 } }));
  }
  return luts;
}
import { AddressLookupTableAccount } from "./solana-sdk.bundle.js";

function ixKey(ix) {
  return ix.programId.toBase58() + "|" + ix.keys.map((k) => k.pubkey.toBase58() + (k.isSigner ? "s" : "") + (k.isWritable ? "w" : "")).join(",") + "|" + Array.from(ix.data).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Builds the transaction for the connected wallet and checks it before the wallet is asked to sign:
// the Jupiter instructions are unchanged, exactly one SOL transfer is appended, from the connected wallet
// to the fixed fee recipient, for exactly the 0.25% fee, and the connected wallet is the only signer.
async function buildChecked(p, user) {
  const r = await fetch(JUP + "/swap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quoteResponse: p.q, userPublicKey: user, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }) });
  if (r.status === 429) throw new Error("The quote service is busy. Please try again in a minute.");
  if (!r.ok) throw new Error("The swap transaction could not be built.");
  const s = await r.json();
  if (!s || !s.swapTransaction) throw new Error("The swap transaction could not be built.");
  const orig = VersionedTransaction.deserialize(Uint8Array.from(atob(s.swapTransaction), (c) => c.charCodeAt(0)));
  const luts = await loadLuts(orig.message);
  const dec = TransactionMessage.decompile(orig.message, { addressLookupTableAccounts: luts });
  if (dec.payerKey.toBase58() !== user) throw new Error("The transaction is not paid by your wallet.");
  if (orig.message.header.numRequiredSignatures !== 1) throw new Error("The transaction asks for an unexpected extra signer.");
  const before = dec.instructions.map(ixKey);
  if (!dec.instructions.some((ix) => ix.programId.toBase58() === JUPITER_PROGRAM)) throw new Error("The transaction does not contain a Jupiter swap.");
  const feePk = new PublicKey(FEE_RECIPIENT);
  if (dec.instructions.some((ix) => ix.programId.toBase58() === SYSTEM_PROGRAM && ix.keys.some((k) => k.pubkey.equals(feePk)))) throw new Error("The transaction already mentions the fee recipient.");
  dec.instructions.push(SystemProgram.transfer({ fromPubkey: dec.payerKey, toPubkey: feePk, lamports: p.fee }));
  const tx = new VersionedTransaction(dec.compileToV0Message(luts));
  const bytes = tx.serialize();
  if (bytes.length > 1232) throw new Error("The transaction is too large.");

  // Re-read the serialized transaction and verify it.
  const back = VersionedTransaction.deserialize(bytes);
  const luts2 = await loadLuts(back.message);
  const d2 = TransactionMessage.decompile(back.message, { addressLookupTableAccounts: luts2 });
  if (back.message.header.numRequiredSignatures !== 1 || d2.payerKey.toBase58() !== user) throw new Error("The transaction asks for an unexpected signer.");
  const after = d2.instructions.map(ixKey);
  if (after.length !== before.length + 1) throw new Error("The transaction has unexpected instructions.");
  for (let i = 0; i < before.length; i++) if (after[i] !== before[i]) throw new Error("The swap instructions changed unexpectedly.");
  const lastIx = d2.instructions[d2.instructions.length - 1];
  const data = Uint8Array.from(lastIx.data);
  if (lastIx.programId.toBase58() !== SYSTEM_PROGRAM || data.length !== 12) throw new Error("The fee instruction is not a SOL transfer.");
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (dv.getUint32(0, true) !== 2) throw new Error("The fee instruction is not a SOL transfer.");
  if (dv.getBigUint64(4, true) !== p.fee) throw new Error("The fee amount is not 0.25%.");
  if (lastIx.keys.length !== 2 || lastIx.keys[0].pubkey.toBase58() !== user || !lastIx.keys[0].isSigner) throw new Error("The fee would not be paid by your wallet.");
  if (lastIx.keys[1].pubkey.toBase58() !== FEE_RECIPIENT || lastIx.keys[1].isSigner) throw new Error("The fee recipient does not match.");
  // No other instruction may move SOL to the fee recipient or add signers.
  return { bytes, tx: back };
}

async function getQuote() {
  if (busy) return;
  const f = $("sw-ft").value, t = $("sw-tt").value;
  if (f === t) { status("Choose two different tokens.", true); return; }
  if (f !== "SOL" && t !== "SOL") { status("Choose SOL on one side of the swap.", true); return; }
  const amount = toBase($("sw-amt").value, TOKENS[f][1]);
  if (!amount) { status("Enter an amount.", true); return; }
  busy = true; status("Getting a route\u2026");
  try {
    last = await plan(f, t, amount);
    const recv = f === "SOL" ? fmtTok(last.q.outAmount, TOKENS[t][1]) + " " + t : fmt(BigInt(last.q.outAmount) - last.fee) + " SOL";
    $("sw-preview").textContent = recv;
    status("");
    openModal();
  } catch (e) {
    last = null; $("sw-preview").textContent = "-";
    status(e && e.message ? e.message : "The quote failed.", true);
  } finally { busy = false; }
}

function openModal() {
  if (!last) return;
  const p = last;
  $("cf-pay").textContent = fmtTok(p.amount, TOKENS[p.f][1]) + " " + p.f;
  $("cf-recv").textContent = p.f === "SOL" ? fmtTok(p.q.outAmount, TOKENS[p.t][1]) + " " + p.t : fmt(BigInt(p.q.outAmount) - p.fee) + " SOL";
  $("cf-min").textContent = p.f === "SOL" ? fmtTok(p.q.otherAmountThreshold, TOKENS[p.t][1]) + " " + p.t : fmt(BigInt(p.q.otherAmountThreshold) - p.fee) + " SOL";
  $("cf-route").textContent = "Jupiter (Solana)";
  $("cf-fee").textContent = fmt(p.fee) + " SOL" + (p.f === "SOL" ? " (taken from the SOL you pay)" : " (taken from the SOL you receive)");
  $("cf-feeto").textContent = FEE_RECIPIENT;
  $("cf-recvto").textContent = account ? account.address : "Chosen when you connect your wallet";
  $("cf-wallets").textContent = "";
  cstatus("");
  $("sw-modal").hidden = false;
  $("cf-confirm").focus();
}

function pickWallet() {
  const list = Array.from(wallets.values());
  if (!list.length) throw new Error("No Solana wallet found in this browser. Install a Solana wallet extension to swap.");
  if (list.length === 1) return Promise.resolve(list[0]);
  return new Promise((resolve) => {
    const box = $("cf-wallets"); box.textContent = "";
    cstatus("Choose your Solana wallet.");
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
  const acc = accs.find((a) => (a.chains || []).includes("solana:mainnet")) || accs[0];
  if (!acc) throw new Error("The wallet did not share an account.");
  try { new PublicKey(acc.address); } catch (_) { throw new Error("The wallet did not share a valid account."); }
  wallet = w; account = acc; showWallet();
  $("cf-recvto").textContent = account.address;
}

async function confirmSwap() {
  if (!last || busy) return;
  const btn = $("cf-confirm"); btn.disabled = true; busy = true;
  try {
    cstatus(account ? "" : "Connect your Solana wallet\u2026");
    await connect();
    cstatus("Preparing the transaction for your wallet\u2026");
    const user = account.address;
    const { f, t, amount } = last;
    const p = await plan(f, t, amount);
    if (user === FEE_RECIPIENT) throw new Error("This wallet cannot use this page.");
    const { bytes } = await buildChecked(p, user);
    last = p;
    openModalKeep();
    cstatus("Approve the swap in your wallet\u2026");
    const chain = (account.chains || []).includes("solana:mainnet") ? "solana:mainnet" : (account.chains || [])[0];
    const res = await wallet.features["solana:signAndSendTransaction"].signAndSendTransaction({ transaction: bytes, account, chain, options: { preflightCommitment: "confirmed" } });
    const sig0 = res && res[0] && res[0].signature;
    const sig = sig0 ? (typeof sig0 === "string" ? sig0 : base58(sig0)) : null;
    closeModal();
    if (sig) {
      const el = $("sw-status"); el.className = "status"; el.textContent = "Swap submitted: ";
      const a = document.createElement("a"); a.href = "https://solscan.io/tx/" + encodeURIComponent(sig); a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = sig.slice(0, 10) + "\u2026";
      el.appendChild(a);
    } else status("Swap submitted.");
    last = null;
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    cstatus(/reject|declin|cancel/i.test(msg) ? "The request was declined in the wallet." : msg, true);
  } finally { busy = false; btn.disabled = false; }
}
function openModalKeep() {
  const p = last;
  $("cf-recv").textContent = p.f === "SOL" ? fmtTok(p.q.outAmount, TOKENS[p.t][1]) + " " + p.t : fmt(BigInt(p.q.outAmount) - p.fee) + " SOL";
  $("cf-min").textContent = p.f === "SOL" ? fmtTok(p.q.otherAmountThreshold, TOKENS[p.t][1]) + " " + p.t : fmt(BigInt(p.q.otherAmountThreshold) - p.fee) + " SOL";
  $("cf-fee").textContent = fmt(p.fee) + " SOL" + (p.f === "SOL" ? " (taken from the SOL you pay)" : " (taken from the SOL you receive)");
}
function base58(bytes) {
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}

$("sw-quote").addEventListener("click", getQuote);
$("cf-confirm").addEventListener("click", confirmSwap);
$("cf-back").addEventListener("click", closeModal);
$("sw-modal").addEventListener("click", (e) => { if (e.target === $("sw-modal")) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
