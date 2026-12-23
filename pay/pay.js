// SwapRoute Pay: non-custodial stablecoin payment links.
// The payer signs transfers in their own wallet: plain ERC-20 transfer() calls
// (payer -> recipient, payer -> fee address). No token approval is requested.
// Funds move directly wallet to wallet; nothing is held by this page.
// Fee (0.25%) and fee address are fixed here and never read from the URL.
(function () {
  "use strict";
  var FEE_RECIPIENT = "0xa22bbf67c85264e2606e133315858f9567deff8d";
  var FEE_BPS = 25n;
  var CHAINS = {
    base: { id: 8453, name: "Base", ex: "https://basescan.org/tx/", tokens: { USDC: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6] } },
    arbitrum: { id: 42161, name: "Arbitrum", ex: "https://arbiscan.io/tx/", tokens: { USDC: ["0xaf88d065e77c8cc2239327c5edb3a432268e5831", 6], USDT: ["0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", 6] } },
    polygon: { id: 137, name: "Polygon", ex: "https://polygonscan.com/tx/", tokens: { USDC: ["0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", 6], USDT: ["0xc2132d05d31c914a87c6611c10748aeb04b58e8f", 6] } },
    optimism: { id: 10, name: "Optimism", ex: "https://optimistic.etherscan.io/tx/", tokens: { USDC: ["0x0b2c639c533813f4aa9d7837caf62653d097ff85", 6], USDT: ["0x94b008aa00579c1307b0ef2c499ad98a8ce58e58", 6] } },
    ethereum: { id: 1, name: "Ethereum", ex: "https://etherscan.io/tx/", tokens: { USDC: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", 6], USDT: ["0xdac17f958d2ee523a2206206994597c13d831ec7", 6] } },
    bnb: { id: 56, name: "BNB Chain", ex: "https://bscscan.com/tx/", tokens: { USDC: ["0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", 18], USDT: ["0x55d398326f99059ff775485246999027b3197955", 18] } },
    avalanche: { id: 43114, name: "Avalanche", ex: "https://snowtrace.io/tx/", tokens: { USDC: ["0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e", 6], USDT: ["0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7", 6] } },
    solana: { solana: true, name: "Solana", tokens: { USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6], SOL: ["", 9] } },
    ton: { ton: true, name: "TON", tokens: { TON: ["", 9] } },
    bitcoin: { bitcoin: true, name: "Bitcoin", tokens: { BTC: ["", 8] } },
    sui: { sui: true, name: "Sui", tokens: { SUI: ["", 9] } },
    cosmos: { cosmos: true, name: "Cosmos Hub", tokens: { ATOM: ["", 6] } },
    aptos: { aptos: true, name: "Aptos", tokens: { APT: ["", 8] } },
    litecoin: { litecoin: true, name: "Litecoin", tokens: { LTC: ["", 8] } }
  };
  var $ = function (id) { return document.getElementById(id); };
  function pad32(h) { return String(h).replace(/^0x/, "").toLowerCase().padStart(64, "0"); }
  function u256(v) { return BigInt(v).toString(16).padStart(64, "0"); }
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || "") && !/^0x0{40}$/i.test(a); }
  // Solana address: base58 of exactly 32 bytes (case-sensitive, never lowercased).
  // TON address: user-friendly form, 48 base64url characters with a CRC16 checksum, workchain 0.
  function isTonAddr(a) {
    if (!/^[EU]Q[A-Za-z0-9_-]{46}$/.test(a || "")) return false;
    try {
      var b = atob(a.replace(/-/g, "+").replace(/_/g, "/"));
      if (b.length !== 36) return false;
      var crc = 0;
      for (var i = 0; i < 34; i++) { crc ^= b.charCodeAt(i) << 8; for (var j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; }
      if (crc !== ((b.charCodeAt(34) << 8) | b.charCodeAt(35))) return false;
      if (b.charCodeAt(1) !== 0) return false;
      if (b.charCodeAt(0) & 0x80) return false;
      for (var k = 2; k < 34; k++) if (b.charCodeAt(k) !== 0) return true;
      return false;
    } catch (e) { return false; }
  }
  function isSolAddr(a) {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || "")) return false;
    var A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", n = 0n;
    for (var i = 0; i < a.length; i++) n = n * 58n + BigInt(A.indexOf(a[i]));
    var bytes = 0; while (n > 0n) { bytes++; n >>= 8n; }
    var lead = 0; while (lead < a.length && a[lead] === "1") lead++;
    return lead + bytes === 32 && a !== "11111111111111111111111111111111";
  }
  function short(a) { return a ? a.slice(0, 6) + "\u2026" + a.slice(-4) : ""; }
  function toBase(amount, dec) {
    var s = String(amount || "").trim().replace(",", ".");
    if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
    var parts = s.split("."), frac = (parts[1] || "");
    if (frac.length > dec) return null;
    var v = BigInt(parts[0] || "0") * (10n ** BigInt(dec)) + BigInt(frac.padEnd(dec, "0") || "0");
    return v > 0n ? v : null;
  }
  function fromBase(raw, dec) {
    var v = BigInt(raw), d = 10n ** BigInt(dec), i = v / d, f = (v % d).toString().padStart(dec, "0").replace(/0+$/, "");
    return i.toString() + (f ? "." + f : "");
  }
  function split(total) { var fee = total * FEE_BPS / 10000n; return { fee: fee, recv: total - fee }; }

  // ---------- create link ----------
  function fillTokens(chainSel, tokSel) {
    var c = CHAINS[chainSel.value], prev = tokSel.value; tokSel.textContent = "";
    Object.keys(c.tokens).forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = t; tokSel.appendChild(o); });
    if (c.tokens[prev]) tokSel.value = prev;
  }
  Object.keys(CHAINS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = CHAINS[k].name; $("c-chain").appendChild(o); });
  $("c-chain").value = "base";
  fillTokens($("c-chain"), $("c-token"));
  $("c-chain").onchange = function () { fillTokens($("c-chain"), $("c-token")); $("c-out").hidden = true; };
  function cstatus(msg, err) { var el = $("c-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  $("c-make").addEventListener("click", function () {
    var to = $("c-to").value.trim(), cn = $("c-chain").value, tk = $("c-token").value, c = CHAINS[cn];
    var sol = !!(c && c.solana), ton = !!(c && c.ton);
    var btcn = !!(c && c.bitcoin), btcOk = !!(window.SR_BTC_ADDR && window.SR_BTC_ADDR.ok(to));
    var suin = !!(c && c.sui), suiOk = !!(window.SR_SUI_ADDR && window.SR_SUI_ADDR.ok(to));
    var atomn = !!(c && c.cosmos), atomOk = !!(window.SR_ATOM_ADDR && window.SR_ATOM_ADDR.ok(to));
    var aptn = !!(c && c.aptos), aptOk = !!(window.SR_APT_ADDR && window.SR_APT_ADDR.ok(to));
    var ltcn = !!(c && c.litecoin), ltcOk = !!(window.SR_LTC_ADDR && window.SR_LTC_ADDR.ok(to));
    if (ltcn ? !ltcOk : aptn ? !aptOk : atomn ? !atomOk : suin ? !suiOk : btcn ? !btcOk : ton ? !isTonAddr(to) : sol ? !isSolAddr(to) : !isAddr(to)) return cstatus(ltcn ? "Enter a valid Litecoin address." : aptn ? "Enter a valid Aptos address." : atomn ? "Enter a valid Cosmos Hub address (cosmos1...)." : suin ? "Enter a valid Sui address." : btcn ? "Enter a valid Bitcoin address." : ton ? "Enter a valid TON wallet address." : sol ? "Enter a valid Solana wallet address." : "Enter a valid EVM wallet address (0x followed by 40 hex characters).", true);
    if (!c.tokens[tk]) return cstatus("Choose a stablecoin.", true);
    var any = $("c-any") && $("c-any").checked;
    var amt = any ? null : toBase($("c-amt").value, c.tokens[tk][1]);
    if (!any && (!amt || split(amt).fee === 0n)) return cstatus("Enter an amount of at least 0.04.", true);
    if (ltcn && !any && amt * 25n / 10000n < 100000n) return cstatus("Enter an amount of at least 0.4 LTC so the 0.25% fee is above the Litecoin dust limit.", true);
    if (btcn && !any && amt * 25n / 10000n < 546n) return cstatus("Enter an amount of at least 0.002184 BTC so the 0.25% fee is above the Bitcoin dust limit.", true);
    var q = new URLSearchParams({ to: ltcn ? window.SR_LTC_ADDR.norm(to) : aptn ? window.SR_APT_ADDR.norm(to) : atomn ? to : suin ? window.SR_SUI_ADDR.norm(to) : btcn ? window.SR_BTC_ADDR.norm(to) : (sol || ton) ? to : to.toLowerCase(), chain: cn, token: tk, amount: any ? "any" : fromBase(amt, c.tokens[tk][1]) });
    var memo = $("c-memo").value.trim().slice(0, 60);
    if (memo) q.set("label", memo);
    var pgLang = (new URLSearchParams(location.search).get("lang") || "").toLowerCase();
    if (["ja", "zh", "ko", "es"].indexOf(pgLang) >= 0) q.set("lang", pgLang);
    var url = location.origin + location.pathname + "?" + q.toString();
    $("c-link").textContent = url; $("c-open").href = url; $("c-out").hidden = false;
    if ($("c-tg")) $("c-tg").href = "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(memo ? "Payment request: " + memo : "Payment request (USDC or USDT)");
    showQr(url);
    if (any) { cstatus("The payer chooses the amount. You receive 99.75% of what the payer sends."); return; }
    var s = split(amt);
    cstatus("Payer sends " + fromBase(amt, c.tokens[tk][1]) + " " + tk + ". You receive " + fromBase(s.recv, c.tokens[tk][1]) + " " + tk + ".");
  });
  function showQr(url) {
    var box = $("c-qr"); if (!box) return;
    box.textContent = ""; box.hidden = true; if ($("c-qr-note")) $("c-qr-note").hidden = true;
    if (typeof qrcode !== "function") return;
    try {
      var qr = qrcode(0, "M"); qr.addData(url); qr.make();
      // Library output is a plain SVG of rectangles; parse as image markup and keep only the SVG element.
      var doc = new DOMParser().parseFromString(qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true }), "image/svg+xml");
      var svg = doc.documentElement;
      if (!svg || svg.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror, script")) return;
      svg.removeAttribute("width"); svg.removeAttribute("height");
      box.appendChild(document.importNode(svg, true));
      box.hidden = false; if ($("c-qr-note")) $("c-qr-note").hidden = false;
    } catch (e) { box.hidden = true; }
  }
  if ($("c-any")) $("c-any").onchange = function () { $("c-amt").disabled = $("c-any").checked; $("c-out").hidden = true; cstatus(""); };
  $("c-copy").addEventListener("click", function () {
    var b = $("c-copy"); if (!navigator.clipboard) return;
    navigator.clipboard.writeText($("c-link").textContent).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy link"; }, 1500); }).catch(function () {});
  });


  // ---------- checkout ----------
  // Security design: the payer never grants a token approval. Each payment is a plain ERC-20
  // transfer() sent by the payer's own wallet to the token contract, so the payer's wallet is the
  // only address that can move the payer's tokens. Wallets that support EIP-5792 batching send the
  // recipient transfer and the 0.25% fee transfer together; other wallets send them one after another.
  var qs = new URLSearchParams(location.search);
  if (!qs.has("to")) return;
  // Solana payment links are handled by solana-pay.js.
  if (qs.get("chain") === "solana") { window.SR_PAY_SOLANA = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  // TON payment links are handled by ton-pay.js.
  if (qs.get("chain") === "ton") { window.SR_PAY_TON = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  // Bitcoin payment links are handled by btc-pay.js.
  if (qs.get("chain") === "bitcoin") { window.SR_PAY_BTC = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  // Sui payment links are handled by sui-pay.js.
  if (qs.get("chain") === "sui") { window.SR_PAY_SUI = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  // Cosmos Hub payment links are handled by cosmos-pay.js.
  if (qs.get("chain") === "cosmos") { window.SR_PAY_ATOM = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  // Litecoin payment links are handled by ltc-pay.js.
  if (qs.get("chain") === "litecoin") { window.SR_PAY_LTC = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  // Aptos payment links are handled by aptos-pay.js.
  if (qs.get("chain") === "aptos") { window.SR_PAY_APT = true; $("create").hidden = true; $("checkout").hidden = false; return; }
  $("create").hidden = true; $("checkout").hidden = false;
  var req = null, account = null;
  var MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11"; // only checked for leftover approvals from an earlier version
  var TRANSFER = "0xa9059cbb";
  var progress = { recvDone: false, feeDone: false, recvHash: null, feeHash: null, batchId: null, batchConfirmed: false };
  function pstatus(msg, err) { var el = $("p-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  function cfstatus(msg, err) { var el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  (function parse() {
    var to = (qs.get("to") || "").trim(), cn = qs.get("chain") || "", tk = qs.get("token") || "";
    var c = CHAINS[cn];
    if (!isAddr(to) || !c || !c.tokens[tk]) { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    var any = qs.get("amount") === "any";
    var amt = any ? null : toBase(qs.get("amount"), c.tokens[tk][1]);
    if (!any && (!amt || split(amt).fee === 0n)) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to: to.toLowerCase(), cn: cn, c: c, tk: tk, token: c.tokens[tk][0], dec: c.tokens[tk][1], amt: amt, any: any };
    if (any) {
      $("p-any").hidden = false; $("p-pay").disabled = true;
      $("p-amt").textContent = tk;
      $("p-chain").textContent = c.name; $("p-to").textContent = req.to;
      $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014";
      var lb0 = (qs.get("label") || "").slice(0, 60);
      $("p-memo").textContent = lb0 ? "Payment for: " + lb0 : "The payment goes straight to the recipient's wallet.";
      $("p-any-amt").addEventListener("input", function () {
        if (progress.recvDone) return;
        var a = toBase($("p-any-amt").value, req.dec);
        if (!a || split(a).fee === 0n) { req.amt = null; $("p-pay").disabled = true; $("p-recv").textContent = "\u2014"; $("p-fee").textContent = "\u2014"; $("p-amt").textContent = tk; return; }
        req.amt = a; var sp = split(a); $("p-pay").disabled = false;
        $("p-amt").textContent = fromBase(a, req.dec) + " " + tk;
        $("p-recv").textContent = fromBase(sp.recv, req.dec) + " " + tk;
        $("p-fee").textContent = fromBase(sp.fee, req.dec) + " " + tk;
      });
      return;
    }
    var s = split(amt);
    $("p-amt").textContent = fromBase(amt, req.dec) + " " + tk;
    $("p-chain").textContent = c.name;
    $("p-to").textContent = req.to;
    $("p-recv").textContent = fromBase(s.recv, req.dec) + " " + tk;
    $("p-fee").textContent = fromBase(s.fee, req.dec) + " " + tk;
    var label = (qs.get("label") || "").slice(0, 60);
    $("p-memo").textContent = label ? "Payment for: " + label : "The payment goes straight to the recipient's wallet.";
  })();

  function provider() { return window.ethereum && typeof window.ethereum.request === "function" ? window.ethereum : null; }
  function showWallet() { $("p-wallet").textContent = account ? short(account) : ""; }

  function transferData(to, amt) { return TRANSFER + pad32(to) + u256(amt); }
  function expected() { var s = split(req.amt); return [{ to: req.to, amt: s.recv }, { to: FEE_RECIPIENT, amt: s.fee }]; }

  // Payment guard: a call must be a plain transfer() to the token contract, with value 0,
  // whose recipient and amount are exactly one of the two expected payments.
  function guardCall(call, idx) {
    try {
      if (!call || String(call.to).toLowerCase() !== req.token) return false;
      if (BigInt(call.value || "0x0") !== 0n) return false;
      var d = String(call.data).toLowerCase();
      if (d.length !== 2 + 8 + 128) return false;
      if (d.slice(0, 10) !== TRANSFER) return false;
      var e = expected()[idx];
      if ("0x" + d.slice(10 + 24, 10 + 64) !== e.to.toLowerCase()) return false;
      if (BigInt("0x" + d.slice(74, 138)) !== e.amt) return false;
      var s = split(req.amt);
      if (s.recv + s.fee !== req.amt) return false;
      return true;
    } catch (e) { return false; }
  }
  function buildCalls() {
    var ex = expected();
    return ex.map(function (e) { return { to: req.token, data: transferData(e.to, e.amt), value: "0x0" }; });
  }

  async function ensureChain(p) {
    var cur = await p.request({ method: "eth_chainId" });
    if (parseInt(cur, 16) === req.c.id) return;
    cfstatus("Switch your wallet to " + req.c.name + "\u2026");
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + req.c.id.toString(16) }] });
  }
  async function readWord(p, to, data) {
    var r = await p.request({ method: "eth_call", params: [{ to: to, data: data }, "latest"] });
    return BigInt(r && r !== "0x" ? r : "0x0");
  }
  async function waitTx(p, hash, what) {
    for (var i = 0; i < 160; i++) {
      var r = await p.request({ method: "eth_getTransactionReceipt", params: [hash] });
      if (r) { if (r.status && BigInt(r.status) === 0n) throw new Error(what + " failed on-chain."); return r; }
      await new Promise(function (res) { setTimeout(res, 2500); });
    }
    throw new Error(what + " is still pending. Check your wallet before trying again.");
  }
  function link(hash) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash || "")) return document.createTextNode(String(hash || ""));
    var a = document.createElement("a"); a.href = req.c.ex + hash; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = hash; return a;
  }
  // Receipt: a clear summary the payer can copy or keep after the payment.
  function receiptRow(box, k, v, href) {
    var row = document.createElement("div"); row.className = "crow";
    var a = document.createElement("span"); a.textContent = k; row.appendChild(a);
    var b;
    if (href) { b = document.createElement("a"); b.href = href; b.target = "_blank"; b.rel = "noopener noreferrer"; }
    else { b = document.createElement("span"); }
    b.className = "mono"; b.textContent = v; row.appendChild(b);
    box.appendChild(row);
  }
  function showReceipt() {
    var box = $("p-receipt"); if (!box || !req || !req.amt) return;
    var sp = split(req.amt);
    var label = (qs.get("label") || "").slice(0, 60);
    var stamp = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
    var batchPending = !!progress.batchId && !progress.batchConfirmed;
    var statusText = batchPending ? "Submitted to the network (confirmation not checked yet)" : "Confirmed on " + req.c.name;
    var lines = [];
    lines.push(["Status", statusText]);
    lines.push(["Amount paid", fromBase(req.amt, req.dec) + " " + req.tk]);
    lines.push(["Recipient received", fromBase(sp.recv, req.dec) + " " + req.tk]);
    lines.push(["Fee (0.25%)", fromBase(sp.fee, req.dec) + " " + req.tk]);
    lines.push(["Network", req.c.name]);
    lines.push(["Recipient", req.to]);
    if (account) lines.push(["Paid from", account]);
    if (label) lines.push(["Label", label]);
    lines.push(["Time", stamp]);
    var txs = [];
    var okHash = function (h) { return /^0x[0-9a-fA-F]{64}$/.test(h || ""); };
    if (okHash(progress.recvHash)) txs.push(["Recipient transfer", progress.recvHash]);
    if (okHash(progress.feeHash) && progress.feeHash !== progress.recvHash) txs.push(["Fee transfer", progress.feeHash]);
    if (txs.length === 1 && progress.feeHash && progress.feeHash === progress.recvHash) txs[0][0] = "Payment transaction";
    txs.forEach(function (t) { lines.push([t[0], t[1]]); });
    if (progress.batchId && !txs.length) lines.push(["Batch", String(progress.batchId)]);
    box.textContent = "";
    var h = document.createElement("h3"); h.textContent = "Payment receipt"; box.appendChild(h);
    var det = document.createElement("div"); det.className = "cdetails";
    lines.forEach(function (l) {
      var t = txs.filter(function (x) { return x[0] === l[0]; })[0];
      receiptRow(det, l[0], l[1], t ? req.c.ex + t[1] : null);
    });
    box.appendChild(det);
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "btn ghost"; btn.textContent = "Copy receipt";
    btn.addEventListener("click", function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText("SwapRoute Pay receipt\n" + lines.map(function (l) { return l[0] + ": " + l[1]; }).join("\n")).then(function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy receipt"; }, 1500); }).catch(function () {});
    });
    box.appendChild(btn);
    var note = document.createElement("p"); note.className = "note";
    note.textContent = "Keep this receipt or send it to the recipient as proof of payment. The transaction link shows the payment on the block explorer.";
    box.appendChild(note);
    box.hidden = false;
  }
  function showDone() {
    $("p-modal").hidden = true;
    var el = $("p-status"); el.className = "status"; el.textContent = "Payment sent. ";
    if (progress.recvHash) { el.appendChild(document.createTextNode("Recipient transfer: ")); el.appendChild(link(progress.recvHash)); el.appendChild(document.createTextNode(" ")); }
    if (progress.feeHash) { el.appendChild(document.createTextNode("Fee transfer: ")); el.appendChild(link(progress.feeHash)); }
    if (progress.batchId && !progress.recvHash) el.appendChild(document.createTextNode("Batch: " + progress.batchId));
    $("p-pay").disabled = true; $("p-pay").textContent = "Paid";
    showReceipt();
  }
  function showPartial() {
    $("p-modal").hidden = true;
    var el = $("p-status"); el.className = "status";
    el.textContent = "The recipient transfer was sent" + (progress.recvHash ? " (" + progress.recvHash + ")" : "") + ". The small fee transfer was not completed. Press the button to finish the fee transfer; the recipient will not be paid twice.";
    $("p-pay").disabled = false; $("p-pay").textContent = "Finish fee transfer";
  }

  // Leftover approvals to Multicall3 from the earlier version of this page can be spent by anyone
  // through Multicall3, so offer to revoke them. Revoking is approve(Multicall3, 0) from the payer.
  async function checkLeftover(p, payer) {
    var box = $("p-leftover"); if (!box) return;
    try {
      var al = await readWord(p, req.token, "0xdd62ed3e" + pad32(payer) + pad32(MULTICALL3));
      box.hidden = !(al > 0n);
    } catch (e) { box.hidden = true; }
  }

  async function atomicSupported(p, payer) {
    try {
      var caps = await p.request({ method: "wallet_getCapabilities", params: [payer] });
      if (!caps || typeof caps !== "object") return false;
      var hex = "0x" + req.c.id.toString(16), c = caps[hex] || caps["0x" + req.c.id.toString(16).padStart(2, "0")] || caps[String(req.c.id)];
      if (!c && caps.atomic) c = caps;
      var st = c && c.atomic && c.atomic.status;
      return st === "supported" || st === "ready";
    } catch (e) { return false; }
  }
  async function waitBatch(p, id) {
    for (var i = 0; i < 160; i++) {
      var st = null;
      try { st = await p.request({ method: "wallet_getCallsStatus", params: [id] }); } catch (e) { st = null; }
      if (st && typeof st.status === "number" && st.status >= 200) {
        var rc = st.receipts || [];
        if (st.status === 200) {
          progress.recvHash = rc[0] && rc[0].transactionHash || null;
          progress.feeHash = rc[1] && rc[1].transactionHash || progress.recvHash;
          return true;
        }
        throw new Error("The payment batch did not succeed (status " + st.status + ").");
      }
      await new Promise(function (res) { setTimeout(res, 2500); });
    }
    return null; // unknown; leave as submitted
  }

  $("p-pay").addEventListener("click", async function () {
    if (!req) return;
    if (!req.amt) return pstatus("Enter the amount you want to pay (at least 0.04).", true);
    var p = provider();
    if (!p) return pstatus("No EVM wallet found in this browser. Open this link in a wallet app or install a wallet extension.", true);
    try {
      var a = await p.request({ method: "eth_requestAccounts" });
      account = a && a[0] ? String(a[0]).toLowerCase() : null;
      showWallet();
      if (!account) return;
      var s = split(req.amt);
      $("cf-pay").textContent = fromBase(req.amt, req.dec) + " " + req.tk;
      $("cf-chain").textContent = req.c.name;
      $("cf-to").textContent = req.to;
      $("cf-recv").textContent = fromBase(s.recv, req.dec) + " " + req.tk;
      $("cf-fee").textContent = fromBase(s.fee, req.dec) + " " + req.tk;
      $("cf-feeto").textContent = FEE_RECIPIENT;
      cfstatus(progress.recvDone ? "Only the fee transfer is left." : ""); $("p-modal").hidden = false;
      checkLeftover(p, account);
    } catch (e) { pstatus(e && e.code === 4001 ? "The request was declined in the wallet." : String(e && e.message || e).slice(0, 200), true); }
  });
  $("cf-back").addEventListener("click", function () { $("p-modal").hidden = true; });

  if ($("p-revoke")) $("p-revoke").addEventListener("click", async function () {
    var p = provider(); if (!p || !account || !req) return;
    var btn = $("p-revoke"); btn.disabled = true;
    try {
      await ensureChain(p);
      var h = await p.request({ method: "eth_sendTransaction", params: [{ from: account, to: req.token, data: "0x095ea7b3" + pad32(MULTICALL3) + u256(0), value: "0x0" }] });
      await waitTx(p, h, "The revoke transaction");
      $("p-leftover").hidden = true;
    } catch (e) { btn.disabled = false; }
  });

  $("cf-confirm").addEventListener("click", async function () {
    if (!req || !account) return;
    var p = provider(), btn = $("cf-confirm");
    btn.disabled = true;
    try {
      await ensureChain(p);
      var nowChain = await p.request({ method: "eth_chainId" });
      if (parseInt(nowChain, 16) !== req.c.id) throw new Error("The wallet is on a different network. Switch it to " + req.c.name + " and try again.");
      var acc = await p.request({ method: "eth_accounts" });
      var payer = acc && acc[0] ? String(acc[0]).toLowerCase() : null;
      if (payer !== account) throw new Error("The connected wallet changed. Go back and press Pay again.");
      var s = split(req.amt);
      var need = (progress.recvDone ? 0n : s.recv) + (progress.feeDone ? 0n : s.fee);
      var bal = await readWord(p, req.token, "0x70a08231" + pad32(payer));
      if (bal < need) throw new Error("Not enough " + req.tk + " in this wallet on " + req.c.name + ".");
      var calls = buildCalls();
      calls.forEach(function (c) { c.from = payer; });
      for (var i = 0; i < 2; i++) if (!guardCall(calls[i], i)) throw new Error("Unexpected payment data, so the payment was stopped.");

      // Path 1: one batched confirmation, only when both transfers are still to be sent.
      if (!progress.recvDone && !progress.feeDone && await atomicSupported(p, payer)) {
        cfstatus("Confirm the payment in your wallet\u2026");
        var id = await p.request({ method: "wallet_sendCalls", params: [{ version: "2.0.0", from: payer, chainId: "0x" + req.c.id.toString(16), atomicRequired: true, calls: calls.map(function (c) { return { to: c.to, data: c.data, value: c.value }; }) }] });
        progress.batchId = typeof id === "string" ? id : (id && id.id) || "";
        cfstatus("Waiting for the payment to confirm\u2026");
        var ok = progress.batchId ? await waitBatch(p, progress.batchId) : null;
        progress.batchConfirmed = ok === true;
        progress.recvDone = true; progress.feeDone = true;
        showDone();
        return;
      }

      // Path 2: the payer's wallet sends each transfer() itself. No approval is involved.
      if (!progress.recvDone) {
        cfstatus("Step 1 of 2: confirm the payment to the recipient in your wallet\u2026");
        var h1 = await p.request({ method: "eth_sendTransaction", params: [{ from: payer, to: calls[0].to, data: calls[0].data, value: "0x0" }] });
        progress.recvHash = h1;
        cfstatus("Waiting for the recipient transfer to confirm\u2026");
        await waitTx(p, h1, "The recipient transfer");
        progress.recvDone = true;
      }
      if (!progress.feeDone) {
        cfstatus("Step 2 of 2: confirm the 0.25% fee transfer in your wallet\u2026");
        var h2;
        try {
          h2 = await p.request({ method: "eth_sendTransaction", params: [{ from: payer, to: calls[1].to, data: calls[1].data, value: "0x0" }] });
        } catch (e2) { showPartial(); return; }
        progress.feeHash = h2;
        cfstatus("Waiting for the fee transfer to confirm\u2026");
        try { await waitTx(p, h2, "The fee transfer"); } catch (e3) { showPartial(); return; }
        progress.feeDone = true;
      }
      showDone();
    } catch (e) {
      if (progress.recvDone && !progress.feeDone) { showPartial(); return; }
      cfstatus(e && e.code === 4001 ? "The request was declined in the wallet." : String(e && e.message || e).slice(0, 220), true);
    } finally { btn.disabled = false; }
  });
  try { var p0 = provider(); if (p0 && p0.on) p0.on("accountsChanged", function (a) { account = a && a[0] ? String(a[0]).toLowerCase() : null; showWallet(); $("p-modal").hidden = true; }); } catch (e) {}
  (async function () { var p = provider(); if (!p) return; try { var a = await p.request({ method: "eth_accounts" }); account = a && a[0] ? String(a[0]).toLowerCase() : null; showWallet(); } catch (e) {} })();
})();
