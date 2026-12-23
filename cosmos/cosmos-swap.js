// SwapRoute Cosmos Hub swap panel. Routes ATOM into other Cosmos Hub tokens through the public Skip Go API.
// Non-custodial: Skip returns one IBC transfer message signed on Cosmos Hub; the browser appends one plain
// bank MsgSend of 0.25% of the ATOM paid to the fixed fee recipient. Only the user's own wallet signs.
// One click on "Swap" fetches a quote and opens one confirmation screen; only "Confirm swap" asks the wallet
// to connect, rebuilds the messages for that wallet, checks them, and then asks to sign.
// The fee (0.25%) and its recipient are fixed here and never read from the URL, cookies or storage.
import { MsgTransfer, MsgSend, TxBody, AuthInfo, TxRaw, PubKey } from "./cosmos-sdk.bundle.js";

const FEE_RECIPIENT = "cosmos156ga4ygep3tsle8kd3rezk7r8r0uzpma3tpt3u";
const FEE_BPS = 25n; // 0.25%
const CHAIN = "cosmoshub-4";
const SKIP = "https://api.skip.build/v2";
const REST = "https://cosmos-rest.publicnode.com";
const SLIPPAGE = "1";
const GAS_PRICE = 0.025; // uatom per gas unit
const TOKENS = {
  USDC: ["ibc/F663521BF1836B00F5F177680F74BFB9A8B5654A694D0D2BC249E03CF2509013", 6, "USDC (Noble)"],
  USDT: ["ibc/C04045E92DAB916D314B19A50796AF0ED1F9DC4E075040242C3D57BCA035D2FA", 6, "USDT"],
  OSMO: ["ibc/14F9BC3E44B8A9C1BE1FB08980FAB87034C9905EF17CF2F5008FC085218811CC", 6, "OSMO"],
  TIA: ["ibc/55148A7DA8BEC90853F68D58085D56ED3531907CEE97C379F9534BDEA7E64698", 6, "TIA"],
  INJ: ["ibc/6469BDA6F62C4F4B8F76629FA1E72A02A3D1DD9E2B22DDB3C3B2296DEAD29AB8", 18, "INJ"],
  STARS: ["factory/cosmos1s8qx0zvz8yd6e4x0mqmqf7fr9vvfn6226hkvrq/ustars", 6, "STARS"],
  dATOM: ["ibc/AFC2F1B2FD45D549E34445E63921ECDECF1EAC68DA72412C2E087BEB503693F2", 6, "dATOM"],
  SCRT: ["ibc/1542F8DC70E7999691E991E1EDEB1B47E65E3A217B1649D347098EE48ACB580F", 6, "SCRT"],
};
const PREFIX = { "cosmoshub-4": "cosmos", "osmosis-1": "osmo", "injective-1": "inj", "phoenix-1": "terra", "neutron-1": "neutron", "noble-1": "noble", "kaiyo-1": "kujira", "core-1": "core", "pacific-1": "sei", "juno-1": "juno", "stargaze-1": "stars", "akashnet-2": "akash", "crescent-1": "cre", "secret-4": "secret", "agoric-3": "agoric", "axelar-dojo-1": "axelar", "dydx-mainnet-1": "dydx", "celestia": "celestia", "stride-1": "stride", "migaloo-1": "migaloo", "archway-1": "archway", "dymension_1100-1": "dym", "chihuahua-1": "chihuahua", "carbon-1": "swth", "pio-mainnet-1": "pio", "regen-1": "regen", "omniflixhub-1": "omniflix", "kichain-2": "ki", "comdex-1": "comdex", "evmos_9001-2": "evmos", "haqq_11235-1": "haqq", "xpla_37-1": "xpla", "quicksilver-2": "quick", "umee-1": "umee", "terra-2": "terra" };
const $ = (id) => document.getElementById(id);

let last = null, busy = false;
let wallet = null, account = null;

// ---------- bech32 ----------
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
function bech32Encode(hrp, bytes) {
  const d = convertbits(Array.from(bytes), 8, 5, true);
  const pm = polymod(hrpExpand(hrp).concat(d, [0, 0, 0, 0, 0, 0])) ^ 1;
  let s = hrp + "1"; for (const x of d) s += CS[x]; for (let i = 0; i < 6; i++) s += CS[(pm >> (5 * (5 - i))) & 31];
  return s;
}
function validCosmos(a) { const d = bech32Decode(a); return !!d && d.hrp === "cosmos" && d.bytes.length === 20; }

// ---------- helpers ----------
function status(msg, err) { const el = $("sw-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
function cstatus(msg, err) { const el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
function short(a) { return a ? a.slice(0, 10) + "\u2026" + a.slice(-4) : ""; }
function fmtU(u) { const n = BigInt(u); const s = (n / 1000000n).toString() + "." + (n % 1000000n).toString().padStart(6, "0"); return s.replace(/\.?0+$/, "") || "0"; }
function fmtTok(raw, dec) { const n = BigInt(raw); const b = 10n ** BigInt(dec); const s = (n / b).toString() + "." + (n % b).toString().padStart(dec, "0"); return s.replace(/\.?0+$/, "") || "0"; }
function b64(bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
function unb64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function hex(bytes) { return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join(""); }
function eq(a, b) { return a.length === b.length && a.every((x, i) => x === b[i]); }

const names = Object.keys(TOKENS);
{
  const sel = $("sw-tt");
  for (const t of names) { const o = document.createElement("option"); o.value = t; o.textContent = TOKENS[t][2]; sel.appendChild(o); }
}
function closeModal() { $("sw-modal").hidden = true; }
function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
["sw-tt", "sw-amt"].forEach((id) => $(id).addEventListener("change", reset));

function toBase(amount, dec) {
  const s = String(amount || "").trim().replace(",", ".");
  if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
  const parts = s.split("."), frac = (parts[1] || "");
  if (frac.length > dec) return null;
  return BigInt(parts[0] || "0") * 10n ** BigInt(dec) + BigInt((frac + "0".repeat(dec)).slice(0, dec) || "0");
}

async function getJson(url, opts) {
  const r = await fetch(url, opts);
  if (r.status === 429) throw new Error("The quote service is busy. Please try again in a minute.");
  let j = null; try { j = await r.json(); } catch (_) {}
  return { ok: r.ok, status: r.status, j };
}

// Quote for swapping swapIn uatom; returns the route and the one Cosmos Hub message.
async function skipRoute(t, swapIn, user) {
  const denom = TOKENS[t][0];
  const base = { source_asset_denom: "uatom", source_asset_chain_id: CHAIN, dest_asset_denom: denom, dest_asset_chain_id: CHAIN, amount_in: swapIn.toString() };
  const rr = await getJson(SKIP + "/fungible/route", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(base) });
  const r = rr.j;
  if (!rr.ok || !r || !r.amount_out || !Array.isArray(r.operations) || !r.operations.length) throw new Error("No route found for this token and amount.");
  if (String(r.amount_in) !== swapIn.toString() || r.source_asset_denom !== "uatom" || r.dest_asset_denom !== denom) throw new Error("The route does not match the request.");
  const chains = r.required_chain_addresses || r.chain_ids || [];
  if (!chains.length || chains[0] !== CHAIN) throw new Error("The route does not start on Cosmos Hub.");
  const dec = bech32Decode(user);
  const addrs = chains.map((c) => { const p = c === CHAIN ? "cosmos" : PREFIX[c]; if (!p) throw new Error("The route uses a chain this page does not support."); return bech32Encode(p, dec.bytes); });
  const mr = await getJson(SKIP + "/fungible/msgs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({}, base, { amount_out: r.amount_out, operations: r.operations, address_list: addrs, slippage_tolerance_percent: SLIPPAGE })) });
  const m = mr.j;
  if (!mr.ok || !m || !Array.isArray(m.txs) || m.txs.length !== 1 || !m.txs[0].cosmos_tx) throw new Error("The route needs more than one transaction, so this page cannot use it.");
  const ct = m.txs[0].cosmos_tx;
  if (ct.chain_id !== CHAIN || ct.signer_address !== user) throw new Error("The transaction is not signed on Cosmos Hub by your wallet.");
  if (!Array.isArray(ct.msgs) || ct.msgs.length !== 1 || ct.msgs[0].msg_type_url !== "/ibc.applications.transfer.v1.MsgTransfer") throw new Error("The transaction is not a single IBC transfer.");
  const mj = JSON.parse(ct.msgs[0].msg);
  if (mj.sender !== user) throw new Error("The transfer is not sent by your wallet.");
  if (!mj.token || mj.token.denom !== "uatom" || String(mj.token.amount) !== swapIn.toString()) throw new Error("The transfer amount does not match the swap.");
  if (mj.source_port !== "transfer" || !/^channel-\d+$/.test(mj.source_channel || "")) throw new Error("The transfer uses an unexpected channel.");
  if (typeof mj.memo !== "string" || !mj.memo.includes(user)) throw new Error("The route does not send the result back to your wallet.");
  if (mj.memo.includes(FEE_RECIPIENT)) throw new Error("The route already mentions the fee recipient.");
  return { r, mj };
}

// Works out the amounts: the fee is 0.25% of the entered ATOM and is taken out of it before the swap.
async function plan(t, amount, user) {
  const fee = amount * FEE_BPS / 10000n;
  const swapIn = amount - fee;
  if (fee <= 0n || swapIn <= 0n) throw new Error("Enter a larger amount.");
  const { r, mj } = await skipRoute(t, swapIn, user);
  return { t, amount, fee, swapIn, r, mj };
}

async function accountInfo(user) {
  const rr = await getJson(REST + "/cosmos/auth/v1beta1/accounts/" + user);
  const a = rr.j && rr.j.account;
  if (!rr.ok || !a) throw new Error("Your Cosmos Hub account was not found on chain. It needs a balance before it can swap.");
  const base = a.base_account || a;
  if (!base.pub_key || base.pub_key["@type"] !== "/cosmos.crypto.secp256k1.PubKey") throw new Error("This account type is not supported by this page.");
  return { number: BigInt(base.account_number), sequence: BigInt(base.sequence), pub: unb64(base.pub_key.key) };
}

// Builds the unsigned transaction for the connected wallet and checks it before the wallet is asked to sign.
async function buildChecked(p, user, pubkeyFromWallet) {
  const mj = p.mj;
  const th = mj.timeout_height || {};
  const tr = MsgTransfer.fromPartial({
    sourcePort: mj.source_port, sourceChannel: mj.source_channel,
    token: { denom: "uatom", amount: p.swapIn.toString() },
    sender: user, receiver: mj.receiver,
    timeoutHeight: { revisionNumber: BigInt(th.revision_number || 0), revisionHeight: BigInt(th.revision_height || 0) },
    timeoutTimestamp: BigInt(mj.timeout_timestamp || 0), memo: mj.memo,
  });
  const send = MsgSend.fromPartial({ fromAddress: user, toAddress: FEE_RECIPIENT, amount: [{ denom: "uatom", amount: p.fee.toString() }] });
  const body = TxBody.fromPartial({ messages: [
    { typeUrl: "/ibc.applications.transfer.v1.MsgTransfer", value: MsgTransfer.encode(tr).finish() },
    { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: MsgSend.encode(send).finish() },
  ], memo: "" });
  const bodyBytes = TxBody.encode(body).finish();
  const acc = await accountInfo(user);
  if (pubkeyFromWallet && !eq(pubkeyFromWallet, acc.pub)) throw new Error("The wallet key does not match the account on chain.");
  // Simulate to size the gas. Read-only; nothing is broadcast.
  let gas = 400000n;
  {
    const ai0 = AuthInfo.fromPartial({ signerInfos: [{ publicKey: { typeUrl: "/cosmos.crypto.secp256k1.PubKey", value: PubKey.encode({ key: acc.pub }).finish() }, modeInfo: { single: { mode: 1 } }, sequence: acc.sequence }], fee: { amount: [], gasLimit: 2000000n } });
    const sim = TxRaw.encode(TxRaw.fromPartial({ bodyBytes, authInfoBytes: AuthInfo.encode(ai0).finish(), signatures: [new Uint8Array(64)] })).finish();
    const sr = await getJson(REST + "/cosmos/tx/v1beta1/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx_bytes: b64(sim) }) });
    if (!sr.ok || !sr.j || !sr.j.gas_info) throw new Error("The transaction did not pass the network check: " + ((sr.j && sr.j.message) || "simulation failed").slice(0, 160));
    gas = BigInt(Math.ceil(Number(sr.j.gas_info.gas_used) * 1.5));
  }
  const feeAmt = BigInt(Math.ceil(Number(gas) * GAS_PRICE));
  const authInfo = AuthInfo.fromPartial({ signerInfos: [{ publicKey: { typeUrl: "/cosmos.crypto.secp256k1.PubKey", value: PubKey.encode({ key: acc.pub }).finish() }, modeInfo: { single: { mode: 1 } }, sequence: acc.sequence }], fee: { amount: [{ denom: "uatom", amount: feeAmt.toString() }], gasLimit: gas } });
  const authInfoBytes = AuthInfo.encode(authInfo).finish();

  // Drain guard: decode the exact bytes that will be signed and check every field.
  const b = TxBody.decode(bodyBytes);
  if (b.messages.length !== 2) throw new Error("The transaction has unexpected messages.");
  if (b.memo || (b.extensionOptions && b.extensionOptions.length) || (b.nonCriticalExtensionOptions && b.nonCriticalExtensionOptions.length) || (b.timeoutHeight && b.timeoutHeight !== 0n)) throw new Error("The transaction has unexpected fields.");
  if (b.messages[0].typeUrl !== "/ibc.applications.transfer.v1.MsgTransfer") throw new Error("The first message is not the swap transfer.");
  const t0 = MsgTransfer.decode(b.messages[0].value);
  if (t0.sender !== user || !t0.token || t0.token.denom !== "uatom" || t0.token.amount !== p.swapIn.toString()) throw new Error("The swap transfer changed unexpectedly.");
  if (t0.sourcePort !== mj.source_port || t0.sourceChannel !== mj.source_channel || t0.receiver !== mj.receiver || t0.memo !== mj.memo) throw new Error("The swap transfer changed unexpectedly.");
  if (b.messages[1].typeUrl !== "/cosmos.bank.v1beta1.MsgSend") throw new Error("The fee message is not a plain send.");
  const s1 = MsgSend.decode(b.messages[1].value);
  if (s1.fromAddress !== user) throw new Error("The fee would not be paid by your wallet.");
  if (s1.toAddress !== FEE_RECIPIENT) throw new Error("The fee recipient does not match.");
  if (s1.amount.length !== 1 || s1.amount[0].denom !== "uatom" || s1.amount[0].amount !== p.fee.toString()) throw new Error("The fee amount is not 0.25%.");
  if (p.fee !== p.amount * FEE_BPS / 10000n || p.swapIn + p.fee !== p.amount) throw new Error("The fee amount is not 0.25%.");
  const ai = AuthInfo.decode(authInfoBytes);
  if (ai.signerInfos.length !== 1 || ai.fee.granter || ai.fee.payer) throw new Error("The transaction asks for an unexpected signer or fee payer.");
  if (ai.fee.amount.length !== 1 || ai.fee.amount[0].denom !== "uatom") throw new Error("The network fee is not paid in ATOM.");
  return { bodyBytes, authInfoBytes, accountNumber: acc.number, gasFee: feeAmt };
}

async function getQuote() {
  if (busy) return;
  const t = $("sw-tt").value;
  const amount = toBase($("sw-amt").value, 6);
  if (!amount) { status("Enter an amount in ATOM.", true); return; }
  busy = true; status("Getting a route\u2026");
  try {
    // Quote before connecting uses a placeholder address only for the route preview.
    const r = await previewRoute(t, amount);
    last = r;
    $("sw-preview").textContent = fmtTok(r.out, TOKENS[t][1]) + " " + TOKENS[t][2];
    status("");
    openModal();
  } catch (e) {
    last = null; $("sw-preview").textContent = "-";
    status(e && e.message ? e.message : "The quote failed.", true);
  } finally { busy = false; }
}

async function previewRoute(t, amount) {
  const fee = amount * FEE_BPS / 10000n;
  const swapIn = amount - fee;
  if (fee <= 0n || swapIn <= 0n) throw new Error("Enter a larger amount.");
  const denom = TOKENS[t][0];
  const rr = await getJson(SKIP + "/fungible/route", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source_asset_denom: "uatom", source_asset_chain_id: CHAIN, dest_asset_denom: denom, dest_asset_chain_id: CHAIN, amount_in: swapIn.toString() }) });
  const r = rr.j;
  if (!rr.ok || !r || !r.amount_out) throw new Error("No route found for this token and amount.");
  if (Number(r.swap_price_impact_percent || 0) > 5) throw new Error("The price impact is too high for this amount.");
  return { t, amount, fee, swapIn, out: r.amount_out };
}

function venues(r) { const v = (r && r.swap_venues) || []; return v.length ? "Skip Go (" + v.map((x) => x.name).join(", ") + ")" : "Skip Go"; }

function openModal() {
  const p = last;
  $("cf-pay").textContent = fmtU(p.amount) + " ATOM";
  $("cf-recv").textContent = fmtTok(p.out, TOKENS[p.t][1]) + " " + TOKENS[p.t][2];
  $("cf-min").textContent = "At least the quoted amount minus 1% slippage";
  $("cf-route").textContent = "Skip Go";
  $("cf-fee").textContent = fmtU(p.fee) + " ATOM (taken from the ATOM you pay)";
  $("cf-feeto").textContent = FEE_RECIPIENT;
  $("cf-recvto").textContent = account ? account : "Chosen when you connect your wallet";
  $("cf-wallets").textContent = "";
  cstatus("");
  $("sw-modal").hidden = false;
  $("cf-confirm").focus();
}

function walletChoices() {
  const out = [];
  if (window.keplr && window.keplr.signDirect) out.push(["Keplr", window.keplr]);
  if (window.leap && window.leap.signDirect && window.leap !== window.keplr) out.push(["Leap", window.leap]);
  if (window.cosmostation && window.cosmostation.providers && window.cosmostation.providers.keplr && window.cosmostation.providers.keplr.signDirect) out.push(["Cosmostation", window.cosmostation.providers.keplr]);
  return out;
}
function pickWallet() {
  const list = walletChoices();
  if (!list.length) throw new Error("No Cosmos wallet found in this browser. Install Keplr or Leap to swap.");
  if (list.length === 1) return Promise.resolve(list[0][1]);
  return new Promise((resolve) => {
    const box = $("cf-wallets"); box.textContent = "";
    cstatus("Choose your Cosmos wallet.");
    for (const [name, w] of list) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost"; b.textContent = name; b.style.marginRight = "8px";
      b.addEventListener("click", () => { box.textContent = ""; resolve(w); });
      box.appendChild(b);
    }
  });
}

async function connect() {
  if (wallet && account) return;
  const w = await pickWallet();
  await w.enable(CHAIN);
  const k = await w.getKey(CHAIN);
  if (!k || !validCosmos(k.bech32Address)) throw new Error("The wallet did not share a valid Cosmos Hub account.");
  wallet = w; account = k.bech32Address; walletPub = k.pubKey ? Uint8Array.from(k.pubKey) : null;
  $("sw-wallet").textContent = short(account);
  $("cf-recvto").textContent = account;
}
let walletPub = null;

async function confirmSwap() {
  if (!last || busy) return;
  const btn = $("cf-confirm"); btn.disabled = true; busy = true;
  try {
    cstatus(account ? "" : "Connect your Cosmos wallet\u2026");
    await connect();
    cstatus("Preparing the transaction for your wallet\u2026");
    const user = account;
    if (user === FEE_RECIPIENT) throw new Error("This wallet cannot use this page.");
    const p = await plan(last.t, last.amount, user);
    const built = await buildChecked(p, user, walletPub);
    last = Object.assign({}, last, { out: p.r.amount_out, route: venues(p.r) });
    $("cf-recv").textContent = fmtTok(p.r.amount_out, TOKENS[p.t][1]) + " " + TOKENS[p.t][2];
    $("cf-route").textContent = venues(p.r);
    $("cf-fee").textContent = fmtU(p.fee) + " ATOM (taken from the ATOM you pay)";
    cstatus("Approve the swap in your wallet\u2026");
    const signed = await wallet.signDirect(CHAIN, user, { bodyBytes: built.bodyBytes, authInfoBytes: built.authInfoBytes, chainId: CHAIN, accountNumber: built.accountNumber });
    if (!signed || !signed.signed || !signed.signature) throw new Error("The wallet did not return a signature.");
    const sd = signed.signed;
    const sb = typeof sd.bodyBytes === "string" ? unb64(sd.bodyBytes) : Uint8Array.from(sd.bodyBytes);
    const sa = typeof sd.authInfoBytes === "string" ? unb64(sd.authInfoBytes) : Uint8Array.from(sd.authInfoBytes);
    if (!eq(sb, built.bodyBytes) || !eq(sa, built.authInfoBytes)) throw new Error("The wallet signed a different transaction, so nothing was sent.");
    const sig = typeof signed.signature.signature === "string" ? unb64(signed.signature.signature) : Uint8Array.from(signed.signature.signature);
    const raw = TxRaw.encode(TxRaw.fromPartial({ bodyBytes: built.bodyBytes, authInfoBytes: built.authInfoBytes, signatures: [sig] })).finish();
    cstatus("Sending the transaction\u2026");
    const br = await getJson(REST + "/cosmos/tx/v1beta1/txs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx_bytes: b64(raw), mode: "BROADCAST_MODE_SYNC" }) });
    const tr = br.j && br.j.tx_response;
    if (!br.ok || !tr) throw new Error("The transaction could not be sent.");
    if (tr.code) throw new Error("The transaction was rejected: " + String(tr.raw_log || "").slice(0, 160));
    closeModal();
    const el = $("sw-status"); el.className = "status"; el.textContent = "Swap submitted: ";
    const a = document.createElement("a"); a.href = "https://www.mintscan.io/cosmos/tx/" + encodeURIComponent(tr.txhash); a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = String(tr.txhash).slice(0, 10) + "\u2026";
    el.appendChild(a);
    el.appendChild(document.createTextNode(". The swapped tokens arrive on Cosmos Hub after the route finishes."));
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
