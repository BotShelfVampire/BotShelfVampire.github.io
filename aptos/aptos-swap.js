// SwapRoute Aptos swap panel. Routes through the public Panora swap API.
// Non-custodial: the swap payload comes from Panora, and only the user's own Aptos wallet signs and sends it.
// One click on "Swap" fetches a quote and opens one confirmation screen; only
// "Confirm swap" asks the wallet to connect, refreshes the quote for that wallet, checks it, and then asks to sign.
// The fee (0.25%) and its recipient are fixed here and never read from the URL, cookies or storage.

const FEE_RECIPIENT = "0x8153e3b24171a17a8dce96b11e11d95328cc4ec193595b3865f31cc91b93422c";
const FEE_PARAM = "11000000000002500"; // Panora encoding whose last digits carry the 0.25% integrator fee
const PANORA = "https://api.panora.exchange/swap";
const PANORA_KEY = "a4^KV_EaTf4MW#ZdvgGKX#HUD^3IFEAOV_kzpIE^3BQGA8pDnrkT7JcIy#HNlLGi"; // public key published in the Panora docs
const ROUTER = "0x1c3206329806286fd2223647c9f9b130e66baeb6d7224a18c1f642ffe48f3b4c::panora_swap::router_entry";
const PLACEHOLDER = "0x1c3206329806286fd2223647c9f9b130e66baeb6d7224a18c1f642ffe48f3b4c";
const TOKENS = {
  APT: ["0xa", 8],
  USDC: ["0xbae207659db88bea0cbead6da0ed00aac12edcdda169e591cd41c94180b46f3b", 6],
  USDt: ["0x357b0b74bc833e95a115ad22604854d6b0fca151cecd94111770e5d6ffc9dc2b", 6],
};
const $ = (id) => document.getElementById(id);

let last = null, busy = false;
let wallet = null, account = null;
const wallets = new Map();

function addWallets(list) {
  for (const w of list) {
    if (!w || !w.features) continue;
    const chains = w.chains || [];
    if (!chains.some((c) => String(c).startsWith("aptos:"))) continue;
    if (!w.features["standard:connect"] || !w.features["aptos:signAndSubmitTransaction"]) continue;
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
function normAddr(a) {
  let s = String(a || "").toLowerCase();
  if (s.startsWith("0x")) s = s.slice(2);
  if (!/^[0-9a-f]{1,64}$/.test(s)) return null;
  return "0x" + s.padStart(64, "0");
}

const names = Object.keys(TOKENS);
for (const [id, def] of [["sw-ft", "APT"], ["sw-tt", "USDC"]]) {
  const sel = $(id);
  for (const t of names) { const o = document.createElement("option"); o.value = t; o.textContent = t; sel.appendChild(o); }
  sel.value = def;
}
function closeModal() { $("sw-modal").hidden = true; }
function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
["sw-ft", "sw-tt", "sw-amt"].forEach((id) => $(id).addEventListener("change", reset));
$("sw-ft").addEventListener("change", () => { if ($("sw-ft").value === $("sw-tt").value) $("sw-tt").value = names.find((n) => n !== $("sw-ft").value); });
$("sw-tt").addEventListener("change", () => { if ($("sw-ft").value === $("sw-tt").value) $("sw-ft").value = names.find((n) => n !== $("sw-tt").value); });

function validAmount(amount, dec) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split(".");
  if ((parts[1] || "").length > dec) return null;
  return Number(s) > 0 ? s : null;
}

async function quote(f, t, amount, toWallet) {
  const p = new URLSearchParams({
    fromTokenAddress: TOKENS[f][0], toTokenAddress: TOKENS[t][0], fromTokenAmount: amount,
    toWalletAddress: toWallet, slippagePercentage: "1",
    integratorFeePercentage: "0.25", integratorFeeAddress: FEE_RECIPIENT,
  });
  const r = await fetch(PANORA + "?" + p.toString(), { method: "POST", headers: { "x-api-key": PANORA_KEY } });
  if (r.status === 429) throw new Error("The quote service is busy. Please try again in a minute.");
  if (!r.ok) throw new Error("No route found for this pair and amount.");
  const j = await r.json();
  const q = j && j.quotes && j.quotes[0];
  if (!q || !q.txData) throw new Error("No route found for this pair and amount.");
  if (String(q.feePercentage) !== "0.25") throw new Error("The route fee is not 0.25%.");
  if (normAddr(j.fromToken && j.fromToken.address) !== normAddr(TOKENS[f][0]) || normAddr(j.toToken && j.toToken.address) !== normAddr(TOKENS[t][0])) throw new Error("The quote tokens do not match your selection.");
  if (!(Number(q.feeTokenAmount) > 0)) throw new Error("The route did not include the 0.25% fee.");
  return { j, q };
}

// Checks the payload handed to the wallet: Panora router entry only, output goes to the connected wallet,
// the fee parameter carries exactly 0.25%, and the fee recipient is the fixed Aptos address.
function verifyPayload(tx, user, f, t) {
  if (!tx || tx.function !== ROUTER) throw new Error("The transaction calls an unexpected function.");
  const a = tx.arguments;
  if (!Array.isArray(a) || a.length !== 20) throw new Error("The transaction has an unexpected shape.");
  if (!(a[0] === null || (Array.isArray(a[0]) && a[0].length === 0))) throw new Error("The transaction asks for an unexpected extra signer.");
  if (normAddr(a[1]) !== normAddr(user)) throw new Error("The swapped tokens would not go to your wallet.");
  if (String(a[18]) !== FEE_PARAM) throw new Error("The fee rate is not 0.25%.");
  if (normAddr(a[19]) !== FEE_RECIPIENT) throw new Error("The fee recipient does not match.");
  const ta = tx.type_arguments || [];
  if (ta.length !== 32) throw new Error("The transaction has unexpected type arguments.");
  const tt = normAddr(TOKENS[t][0]);
  if (normAddr(a[15]) !== tt) throw new Error("The transaction output token does not match your selection.");
  return true;
}

async function getQuote() {
  if (busy) return;
  const f = $("sw-ft").value, t = $("sw-tt").value;
  if (f === t) { status("Choose two different tokens.", true); return; }
  const amount = validAmount($("sw-amt").value, TOKENS[f][1]);
  if (!amount) { status("Enter an amount.", true); return; }
  busy = true; status("Getting a route\u2026");
  try {
    const { j, q } = await quote(f, t, amount, account ? account.address : PLACEHOLDER);
    last = { f, t, amount, j, q };
    $("sw-preview").textContent = q.toTokenAmount + " " + t;
    status("");
    openModal();
  } catch (e) {
    last = null; $("sw-preview").textContent = "-";
    status(e && e.message ? e.message : "The quote failed.", true);
  } finally { busy = false; }
}

function openModal() {
  if (!last) return;
  const { f, t, q, j } = last;
  $("cf-pay").textContent = last.amount + " " + f;
  $("cf-recv").textContent = q.toTokenAmount + " " + t;
  $("cf-min").textContent = q.minToTokenAmount + " " + t;
  $("cf-route").textContent = "Panora (Aptos)";
  $("cf-fee").textContent = q.feeTokenAmount + " " + ((j.feeToken && j.feeToken.symbol) || "");
  $("cf-feeto").textContent = FEE_RECIPIENT;
  $("cf-recvto").textContent = account ? account.address : "Chosen when you connect your wallet";
  $("cf-wallets").textContent = "";
  cstatus("");
  $("sw-modal").hidden = false;
  $("cf-confirm").focus();
}

function pickWallet() {
  const list = Array.from(wallets.values());
  if (!list.length) throw new Error("No Aptos wallet found in this browser. Install an Aptos wallet extension to swap.");
  if (list.length === 1) return Promise.resolve(list[0]);
  return new Promise((resolve) => {
    const box = $("cf-wallets"); box.textContent = "";
    cstatus("Choose your Aptos wallet.");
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
  const acc = accs.find((a) => (a.chains || []).includes("aptos:mainnet")) || accs[0];
  if (!acc || !normAddr(acc.address)) throw new Error("The wallet did not share an account.");
  wallet = w; account = acc; showWallet();
  $("cf-recvto").textContent = account.address;
}

async function confirmSwap() {
  if (!last || busy) return;
  const btn = $("cf-confirm"); btn.disabled = true; busy = true;
  try {
    cstatus(account ? "" : "Connect your Aptos wallet\u2026");
    await connect();
    cstatus("Preparing the transaction for your wallet\u2026");
    const user = normAddr(account.address);
    const { f, t, amount } = last;
    const { q } = await quote(f, t, amount, user);
    const tx = q.txData;
    verifyPayload(tx, user, f, t);
    $("cf-recv").textContent = q.toTokenAmount + " " + t;
    $("cf-min").textContent = q.minToTokenAmount + " " + t;
    cstatus("Approve the swap in your wallet\u2026");
    const payload = { function: tx.function, typeArguments: tx.type_arguments, functionArguments: tx.arguments.map((x, i) => (i === 0 && x === null ? [] : x)) };
    const res = await wallet.features["aptos:signAndSubmitTransaction"].signAndSubmitTransaction({ payload, account });
    const hash = res && (res.hash || (res.result && res.result.hash));
    closeModal();
    if (hash) {
      const el = $("sw-status"); el.className = "status"; el.textContent = "Swap submitted: ";
      const a = document.createElement("a"); a.href = "https://explorer.aptoslabs.com/txn/" + encodeURIComponent(hash) + "?network=mainnet"; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = String(hash).slice(0, 10) + "\u2026";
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
