// SwapRoute TON swap panel. Swaps TON for USDT, UTYA, CATS, REDO or CHERRY through a STON.fi pool; the swap message is built locally with the STON.fi SDK.
// Non-custodial: the user's own TON wallet sends two messages in one transaction: the STON.fi swap of 99.75% of the TON,
// and one plain TON transfer of 0.25% to the fixed fee recipient. Only the user's wallet signs.
// One click on "Swap" fetches a quote and opens one confirmation screen; only "Confirm swap" asks the wallet to connect,
// rebuilds the messages for that wallet, checks them, and then asks to sign.
// The fee (0.25%) and its recipient are fixed here and never read from the URL, cookies or storage.
import { DEX, pTON, TonClient, Address, Cell, TonConnectUI } from "./ton-sdk.bundle.js";

const FEE_RECIPIENT = "UQBimKw2uQPOZYXFYHNL6pcT3NwtUiBKrsQCPayIhPoArNlV";
const FEE_BPS = 25n; // 0.25%
const TON_NATIVE = "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c";
// Assets the user can receive. askWallet is the router v1 jetton wallet for that asset, read from the built swap message.
const OUTS = {
  USDT: { sym: "USDT", dec: 6, addr: "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs", askWallet: "EQBO7JIbnU1WoNlGdgFtScJrObHXkBp-FT5mAz8UagiG9KQR" },
  UTYA: { sym: "UTYA", dec: 9, addr: "EQBaCgUwOoc6gHCNln_oJzb0mVs79YG7wYoavh-o1ItaneLA", askWallet: "EQChVWhcwvtaSX0ukfOSnS8VGu42moMgHImr_faVzdmMoRsa" },
  CATS: { sym: "CATS", dec: 9, addr: "EQBadq9p12uC1KfSiPCAaoEvhpXPHj7hBWq-mqGntuwE2C1C", askWallet: "EQDJStlU6l5rpB05eQLNlM2mkzlAIwUoKH40lm0s4NxrQyeD" },
  REDO: { sym: "REDO", dec: 9, addr: "EQBZ_cafPyDr5KUTs0aNxh0ZTDhkpEZONmLJA2SNGlLm4Cko", askWallet: "EQA_4uah8neMWm1HDhg-fSCJTQH3OzooYOfhuAosAarJP_nk" },
  CHERRY: { sym: "CHERRY", dec: 9, addr: "EQBKRSNRkeP1-2jcg5T_f__0s5Hj-vrbfNLMQy8dnZs7xd_p", askWallet: "EQBGt6XyYt3Yubp0446XbiEZ67Z3wHyemECZ4_RI0YQ1OYiV" },
};
function outChoice() { const el = $("sw-to"); return el && OUTS[el.value] ? OUTS[el.value] : OUTS.USDT; }
const ROUTER_V1 = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
const STON = "https://api.ston.fi/v1/swap/simulate";
const TONCENTER = "https://ton.access.orbs.network/1/mainnet/toncenter-api-v2/jsonRPC";
const JETTON_TRANSFER = 0x0f8a7ea5;
const $ = (id) => document.getElementById(id);

let last = null, busy = false;
let tc = null, account = null;
const client = new TonClient({ endpoint: TONCENTER });

const raw = (a) => (typeof a === "string" ? Address.parse(a) : a).toRawString();
const FEE_RAW = raw(FEE_RECIPIENT);
const ROUTER_RAW = raw(ROUTER_V1);

function status(msg, err) { const el = $("sw-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
function cstatus(msg, err) { const el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
function short(a) { return a ? a.slice(0, 6) + "\u2026" + a.slice(-4) : ""; }
function fmt(n, dec) { n = BigInt(n); const b = 10n ** BigInt(dec); const s = (n / b).toString() + "." + (n % b).toString().padStart(dec, "0"); return s.replace(/\.?0+$/, "") || "0"; }
function friendly(a) { return (typeof a === "string" ? Address.parse(a) : a).toString({ bounceable: false }); }

function closeModal() { $("sw-modal").hidden = true; }
function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
$("sw-amt").addEventListener("change", reset);

function toBase(amount, dec) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split("."), frac = (parts[1] || "");
  if (frac.length > dec) return null;
  return BigInt(parts[0] || "0") * 10n ** BigInt(dec) + BigInt((frac + "0".repeat(dec)).slice(0, dec) || "0");
}

async function simulate(units, o) {
  const q = new URLSearchParams({ offer_address: TON_NATIVE, ask_address: o.addr, units: units.toString(), slippage_tolerance: "0.01" });
  const r = await fetch(STON + "?" + q.toString(), { method: "POST", headers: { "content-type": "application/json" } });
  if (r.status === 429) throw new Error("The quote service is busy. Please try again in a minute.");
  if (!r.ok) throw new Error("No route found for this amount.");
  const s = await r.json();
  if (!s || !s.ask_units || !s.min_ask_units || String(s.offer_units) !== units.toString()) throw new Error("No route found for this amount.");
  if (raw(s.offer_address) !== raw(TON_NATIVE) || raw(s.ask_address) !== raw(o.addr)) throw new Error("The quote does not match the request.");
  if (!s.router || s.router.major_version !== 1 || raw(s.router_address) !== ROUTER_RAW) throw new Error("The quote uses a pool this page does not support.");
  if (Number(s.price_impact || 0) > 0.05) throw new Error("The price impact is too high for this amount.");
  return s;
}

// The fee is 0.25% of the entered TON and is taken out of it before the swap.
async function plan(amount, o = outChoice()) {
  const fee = amount * FEE_BPS / 10000n;
  const swapIn = amount - fee;
  if (fee <= 0n || swapIn <= 0n) throw new Error("Enter a larger amount.");
  const s = await simulate(swapIn, o);
  return { amount, fee, swapIn, s, o };
}

// Reads the STON.fi v1 swap message: jetton transfer of pTON to the router, with the swap details inside.
function readSwapBody(cell) {
  const s = cell.beginParse();
  const op = s.loadUint(32);
  s.loadUintBig(64); // query id
  const amount = s.loadCoins();
  const dest = s.loadAddress();
  const response = s.loadMaybeAddress();
  s.loadMaybeRef(); // custom payload
  const fwd = s.loadCoins();
  const swap = s.loadBit() ? s.loadRef().beginParse() : s;
  const swapOp = swap.loadUint(32);
  const askWallet = swap.loadAddress();
  const minAsk = swap.loadCoins();
  const receiver = swap.loadAddress();
  const tail = swap.remainingBits;
  const referralBit = tail > 0 ? swap.loadBit() : false;
  return { op, amount, dest, response, fwd, swapOp, askWallet, minAsk, receiver, tail, referralBit, rest: swap.remainingBits + swap.remainingRefs };
}

async function buildChecked(p, user) {
  const router = client.open(new DEX.v1.Router(ROUTER_V1));
  const params = await router.getSwapTonToJettonTxParams({ userWalletAddress: user, proxyTon: new pTON.v1(), offerAmount: p.swapIn, minAskAmount: BigInt(p.s.min_ask_units), askJettonAddress: p.o.addr });
  const swapTo = params.to.toString({ bounceable: true });
  const swapAmount = params.value;
  const payload = params.body.toBoc().toString("base64");
  if (swapAmount <= p.swapIn || swapAmount - p.swapIn > 500000000n) throw new Error("The swap message asks for an unexpected amount of TON.");
  const messages = [
    { address: swapTo, amount: swapAmount.toString(), payload },
    { address: FEE_RECIPIENT, amount: p.fee.toString() },
  ];

  // Drain guard: read the messages back and check every field.
  if (messages.length !== 2) throw new Error("The transaction has unexpected messages.");
  const m0 = messages[0], m1 = messages[1];
  const b = readSwapBody(Cell.fromBase64(m0.payload));
  if (b.op !== JETTON_TRANSFER) throw new Error("The swap message is not a STON.fi swap.");
  if (b.amount !== p.swapIn) throw new Error("The swap amount does not match.");
  if (raw(b.dest) !== ROUTER_RAW) throw new Error("The swap does not go to the STON.fi router.");
  if (b.response && raw(b.response) !== raw(user)) throw new Error("The swap does not return excess TON to your wallet.");
  if (!b.askWallet || raw(b.askWallet) !== raw(p.o.askWallet)) throw new Error("The swap does not buy the token you selected.");
  if (!b.receiver || raw(b.receiver) !== raw(user)) throw new Error("The swap does not send the tokens to your wallet.");
  if (b.minAsk !== BigInt(p.s.min_ask_units)) throw new Error("The minimum received changed unexpectedly.");
  if (b.referralBit || b.rest !== 0) throw new Error("The swap message has unexpected extra fields.");
  if (BigInt(m0.amount) !== swapAmount) throw new Error("The swap amount changed unexpectedly.");
  if (raw(m1.address) !== FEE_RAW) throw new Error("The fee recipient does not match.");
  if (BigInt(m1.amount) !== p.fee || p.fee !== p.amount * FEE_BPS / 10000n || p.swapIn + p.fee !== p.amount) throw new Error("The fee amount is not 0.25%.");
  if (m1.payload || m1.stateInit) throw new Error("The fee message is not a plain TON transfer.");
  if (raw(user) === FEE_RAW) throw new Error("This wallet cannot use this page.");
  // The payload must not carry the fee recipient anywhere.
  const flat = params.body.toBoc().toString("hex");
  if (flat.includes(Address.parse(FEE_RECIPIENT).hash.toString("hex"))) throw new Error("The swap message mentions the fee recipient.");
  return { messages, swapAmount };
}

async function getQuote() {
  if (busy) return;
  const amount = toBase($("sw-amt").value, 9);
  if (!amount) { status("Enter an amount in TON.", true); return; }
  busy = true; status("Getting a quote\u2026");
  try {
    last = await plan(amount, outChoice());
    $("sw-preview").textContent = fmt(last.s.ask_units, last.o.dec) + " " + last.o.sym;
    status("");
    openModal();
  } catch (e) {
    last = null; $("sw-preview").textContent = "-";
    status(e && e.message ? e.message : "The quote failed.", true);
  } finally { busy = false; }
}

function openModal() {
  const p = last;
  $("cf-pay").textContent = fmt(p.amount, 9) + " TON";
  $("cf-recv").textContent = fmt(p.s.ask_units, p.o.dec) + " " + p.o.sym;
  $("cf-min").textContent = fmt(p.s.min_ask_units, p.o.dec) + " " + p.o.sym;
  $("cf-route").textContent = "STON.fi (TON)";
  $("cf-fee").textContent = fmt(p.fee, 9) + " TON (taken from the TON you pay)";
  $("cf-feeto").textContent = FEE_RECIPIENT;
  $("cf-recvto").textContent = account ? friendly(account) : "Chosen when you connect your wallet";
  cstatus("");
  $("sw-modal").hidden = false;
  $("cf-confirm").focus();
}

function getTonConnect() {
  if (!tc) {
    tc = new TonConnectUI({ manifestUrl: new URL("tonconnect-manifest.json", location.href).toString(), buttonRootId: "tonconnect" });
    tc.uiOptions = { language: "en" };
  }
  return tc;
}

async function connect() {
  const t = getTonConnect();
  if (t.connected && t.account) { account = t.account.address; return; }
  cstatus("Connect your TON wallet\u2026");
  await t.openModal();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { unsub(); reject(new Error("The wallet was not connected.")); }, 180000);
    const unsub = t.onStatusChange((w) => { if (w) { clearTimeout(timer); unsub(); resolve(); } }, () => { clearTimeout(timer); unsub(); reject(new Error("The wallet was not connected.")); });
    const onClose = t.onModalStateChange((st) => { if (st.status === "closed" && !t.connected) { clearTimeout(timer); unsub(); onClose(); reject(new Error("The wallet was not connected.")); } });
  });
  if (!t.account) throw new Error("The wallet did not share an account.");
  account = t.account.address;
  $("sw-wallet").textContent = short(friendly(account));
  $("cf-recvto").textContent = friendly(account);
}

async function confirmSwap() {
  if (!last || busy) return;
  const btn = $("cf-confirm"); btn.disabled = true; busy = true;
  try {
    await connect();
    cstatus("Preparing the transaction for your wallet\u2026");
    const user = friendly(account);
    const p = await plan(last.amount, last.o);
    const { messages } = await buildChecked(p, user);
    last = p;
    $("cf-recv").textContent = fmt(p.s.ask_units, p.o.dec) + " " + p.o.sym;
    $("cf-min").textContent = fmt(p.s.min_ask_units, p.o.dec) + " " + p.o.sym;
    cstatus("Approve the swap in your wallet\u2026");
    const res = await getTonConnect().sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 300, network: "-239", from: account, messages });
    closeModal();
    status(res && res.boc ? "Swap signed and sent by your wallet." : "Swap submitted.");
    last = null;
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    cstatus(/reject|declin|cancel|closed/i.test(msg) ? "The request was declined in the wallet." : msg, true);
  } finally { busy = false; btn.disabled = false; }
}

$("sw-quote").addEventListener("click", getQuote);
$("cf-confirm").addEventListener("click", confirmSwap);
$("cf-back").addEventListener("click", closeModal);
$("sw-modal").addEventListener("click", (e) => { if (e.target === $("sw-modal")) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

function syncOut() {
  $("sw-title").textContent = "Swap TON to " + outChoice().sym;
  $("sw-preview").textContent = "-";
  status("");
}
if ($("sw-to")) { $("sw-to").addEventListener("change", () => { last = null; closeModal(); syncOut(); }); syncOut(); }
