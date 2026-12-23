// SwapRoute same-chain swap panel. Routes through the KyberSwap Aggregator API, not LI.FI.
// KyberSwap's published excluded jurisdictions do not include the United States.
// Non-custodial: the unsigned transaction is signed and sent by the user's own wallet.
// One click on "Swap" fetches the quote and opens one confirmation screen; only
// "Confirm swap" asks the wallet to sign.
// The fee (0.25%) and its recipient are fixed here and never read from the URL, cookies or storage.
(function () {
  "use strict";
  var E = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  var FEE_RECIPIENT = "0xa22BbF67c85264e2606E133315858f9567DEfF8D";
  var FEE_BPS = 25;
  var SLIPPAGE_BPS = 50;
  var ROUTER = "0x6131b5fae19ea4f9d964eac0408e4408b66337b5";
  var SELECTOR = "0xe21fd0e9";
  var API = "https://aggregator-api.kyberswap.com/";
  var CHAINS = {
    ethereum: { id: 1, api: "ethereum", native: "ETH", ex: "https://etherscan.io/tx/", tokens: { ETH: [E, 18], WETH: ["0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", 18], USDC: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", 6], USDT: ["0xdac17f958d2ee523a2206206994597c13d831ec7", 6] } },
    base: { id: 8453, api: "base", native: "ETH", ex: "https://basescan.org/tx/", tokens: { ETH: [E, 18], WETH: ["0x4200000000000000000000000000000000000006", 18], USDC: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6] } },
    arbitrum: { id: 42161, api: "arbitrum", native: "ETH", ex: "https://arbiscan.io/tx/", tokens: { ETH: [E, 18], WETH: ["0x82af49447d8a07e3bd95bd0d56f35241523fbab1", 18], USDC: ["0xaf88d065e77c8cc2239327c5edb3a432268e5831", 6], USDT: ["0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", 6] } },
    optimism: { id: 10, api: "optimism", native: "ETH", ex: "https://optimistic.etherscan.io/tx/", tokens: { ETH: [E, 18], WETH: ["0x4200000000000000000000000000000000000006", 18], USDC: ["0x0b2c639c533813f4aa9d7837caf62653d097ff85", 6] } },
    polygon: { id: 137, api: "polygon", native: "POL", ex: "https://polygonscan.com/tx/", tokens: { POL: [E, 18], USDC: ["0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", 6], USDT: ["0xc2132d05d31c914a87c6611c10748aeb04b58e8f", 6] } },
    bnb: { id: 56, api: "bsc", native: "BNB", ex: "https://bscscan.com/tx/", tokens: { BNB: [E, 18], USDC: ["0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", 18], USDT: ["0x55d398326f99059ff775485246999027b3197955", 18] } },
    avalanche: { id: 43114, api: "avalanche", native: "AVAX", ex: "https://snowtrace.io/tx/", tokens: { AVAX: [E, 18], USDC: ["0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e", 6], USDT: ["0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7", 6] } }
  };
  var MSG = {
    en: { loading: "Getting a route\u2026", noWallet: "No EVM wallet found in this browser. Install a wallet extension to swap.", rejected: "The request was declined in the wallet.", feeMissing: "The route did not include the expected 0.25% fee, so the swap was stopped.", badTarget: "Unexpected transaction target or amount, so the swap was stopped.", badAmount: "Enter an amount greater than zero.", same: "Choose two different tokens.", connect: "Connect wallet", approving: "Approve the token in your wallet\u2026", sending: "Confirm the swap in your wallet\u2026", switching: "Switch your wallet to the selected chain\u2026", sent: "Transaction sent: ", stale: "The quote expired. Go back and press Swap again.", changed: "The connected wallet changed. Go back and press Swap again." },
    es: { loading: "Buscando una ruta\u2026", noWallet: "No se encontr\u00f3 ninguna wallet EVM en este navegador. Instala una extensi\u00f3n de wallet para hacer el swap.", rejected: "La solicitud fue rechazada en la wallet.", feeMissing: "La ruta no incluy\u00f3 la comisi\u00f3n esperada del 0,25 %, as\u00ed que se detuvo el swap.", badTarget: "Destino o importe de transacci\u00f3n inesperado, as\u00ed que se detuvo el swap.", badAmount: "Introduce un importe mayor que cero.", same: "Elige dos tokens diferentes.", connect: "Conectar wallet", approving: "Aprueba el token en tu wallet\u2026", sending: "Confirma el swap en tu wallet\u2026", switching: "Cambia tu wallet a la cadena seleccionada\u2026", sent: "Transacci\u00f3n enviada: ", stale: "La cotizaci\u00f3n caduc\u00f3. Vuelve atr\u00e1s y pulsa Swap otra vez.", changed: "La wallet conectada cambi\u00f3. Vuelve atr\u00e1s y pulsa Swap otra vez." }
  };
  var m = MSG[(document.documentElement.lang || "en").slice(0, 2)] || MSG.en;
  var $ = function (id) { return document.getElementById(id); };
  var account = null, last = null, busy = false;

  function status(msg, err) { var el = $("sw-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  function cstatus(msg, err) { var el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  function provider() { return window.ethereum && typeof window.ethereum.request === "function" ? window.ethereum : null; }
  function short(a) { return a ? a.slice(0, 6) + "\u2026" + a.slice(-4) : ""; }
  function showWallet() { $("sw-wallet").textContent = account ? short(account) : ""; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  Object.keys(CHAINS).forEach(function (c) { var o = document.createElement("option"); o.value = c; o.textContent = cap(c === "bnb" ? "BNB Chain" : c); $("sw-fc").appendChild(o); });
  $("sw-fc").value = "arbitrum";
  function fillTokens() {
    var c = CHAINS[$("sw-fc").value], names = Object.keys(c.tokens);
    [["sw-ft", names[names.length > 2 ? 2 : 1]], ["sw-tt", names[0]]].forEach(function (p) {
      var sel = $(p[0]), prev = sel.value; sel.textContent = "";
      names.forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = t; sel.appendChild(o); });
      sel.value = names.indexOf(prev) >= 0 ? prev : p[1];
    });
  }
  fillTokens();
  function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
  $("sw-fc").onchange = function () { fillTokens(); reset(); };
  ["sw-ft", "sw-tt", "sw-amt"].forEach(function (id) { $(id).addEventListener("change", reset); });

  function toBase(amount, dec) {
    var s = String(amount || "").trim().replace(",", ".");
    if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
    var parts = s.split("."), frac = (parts[1] || "").slice(0, dec).padEnd(dec, "0");
    var v = BigInt(parts[0] || "0") * (10n ** BigInt(dec)) + BigInt(frac || "0");
    return v > 0n ? v : null;
  }
  function fromBase(raw, dec) {
    var v = BigInt(raw), d = 10n ** BigInt(dec), i = v / d, f = (v % d).toString().padStart(dec, "0").slice(0, 6).replace(/0+$/, "");
    return i.toString() + (f ? "." + f : "");
  }
  function pad32(h) { return String(h).replace(/^0x/, "").toLowerCase().padStart(64, "0"); }
  function hexQty(v) { return typeof v === "string" && v.startsWith("0x") ? v : "0x" + BigInt(v).toString(16); }
  function usd(x) { var n = Number(x); return isFinite(n) && n > 0 ? "$" + n.toFixed(2) : "-"; }

  async function getRoute(c, fromTok, toTok, amountRaw) {
    var q = new URLSearchParams({ tokenIn: fromTok, tokenOut: toTok, amountIn: amountRaw.toString(), feeAmount: String(FEE_BPS), isInBps: "true", chargeFeeBy: "currency_in", feeReceiver: FEE_RECIPIENT });
    var r = await fetch(API + c.api + "/api/v1/routes?" + q.toString(), { headers: { accept: "application/json", "x-client-id": "swaproute" }, referrerPolicy: "no-referrer" });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok || !j.data || !j.data.routeSummary) throw new Error("Quote failed (HTTP " + r.status + ")" + (j.message ? ": " + String(j.message).slice(0, 160) : ""));
    var rs = j.data.routeSummary, ef = rs.extraFee || {};
    if (String(ef.feeAmount) !== String(FEE_BPS) || ef.isInBps !== true || String(ef.feeReceiver || "").toLowerCase() !== FEE_RECIPIENT.toLowerCase() || ef.chargeFeeBy !== "currency_in") throw new Error(m.feeMissing);
    if (String(rs.tokenIn).toLowerCase() !== fromTok || String(rs.tokenOut).toLowerCase() !== toTok || String(rs.amountIn) !== amountRaw.toString()) throw new Error(m.badTarget);
    if (String(rs.routerAddress || j.data.routerAddress || "").toLowerCase() !== ROUTER) throw new Error(m.badTarget);
    return rs;
  }
  async function build(c, rs, sender) {
    var r = await fetch(API + c.api + "/api/v1/route/build", { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "x-client-id": "swaproute" }, body: JSON.stringify({ routeSummary: rs, sender: sender, recipient: sender, slippageTolerance: SLIPPAGE_BPS }), referrerPolicy: "no-referrer" });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok || !j.data || !j.data.data) throw new Error("Could not build the transaction (HTTP " + r.status + ")" + (j.message ? ": " + String(j.message).slice(0, 160) : ""));
    var d = j.data, data = String(d.data).toLowerCase();
    if (String(d.routerAddress).toLowerCase() !== ROUTER) throw new Error(m.badTarget);
    if (data.slice(0, 10) !== SELECTOR || data.indexOf(FEE_RECIPIENT.slice(2).toLowerCase()) < 0) throw new Error(m.feeMissing);
    if (String(d.amountIn) !== String(rs.amountIn)) throw new Error(m.badTarget);
    var native = String(rs.tokenIn).toLowerCase() === E;
    var value = BigInt(d.transactionValue || "0");
    if (native ? value !== BigInt(rs.amountIn) : value !== 0n) throw new Error(m.badTarget);
    var g = guardKyber(d.data, d.transactionValue || "0", { user: sender, fromToken: rs.tokenIn, toToken: rs.tokenOut, amountRaw: rs.amountIn });
    if (!g.ok) throw new Error(m.badTarget);
    return d;
  }

  // ---- Drain guard for the KyberSwap MetaAggregationRouterV2 swap(SwapExecutionParams) call.
  // Decodes the calldata itself and refuses any transaction that would move more than the entered
  // amount, or pay the output to anyone other than the connected wallet.
  function gWord(h, off) {
    if (!Number.isSafeInteger(off) || off < 0 || (off + 32) * 2 > h.length) throw new Error("short");
    return h.slice(off * 2, (off + 32) * 2);
  }
  function gUint(h, off) { return BigInt("0x" + gWord(h, off)); }
  function gAddr(h, off) { var w = gWord(h, off); if (!/^0{24}/.test(w)) throw new Error("dirty"); return w.slice(24); }
  function gOff(h, off) { var v = gUint(h, off); if (v > 1000000n || v % 32n !== 0n) throw new Error("offset"); return Number(v); }
  function gArrAddr(h, at) { var n = Number(gUint(h, at)); if (n > 20) throw new Error("n"); var o = []; for (var i = 0; i < n; i++) o.push(gAddr(h, at + 32 + 32 * i)); return o; }
  function gArrU(h, at) { var n = Number(gUint(h, at)); if (n > 20) throw new Error("n"); var o = []; for (var i = 0; i < n; i++) o.push(gUint(h, at + 32 + 32 * i)); return o; }
  function normTok(a) { var s = String(a || "").toLowerCase().replace(/^0x/, ""); return s === E.slice(2) ? "0".repeat(40) : s; }
  function guardKyber(data, value, expect) {
    try {
      var raw = String(data || "").toLowerCase();
      if (!/^0x[0-9a-f]+$/.test(raw) || raw.slice(0, 10) !== SELECTOR) return { ok: false, why: "selector" };
      var h = raw.slice(10);
      var P = gOff(h, 0);
      var callTarget = gAddr(h, P);
      var D = P + gOff(h, P + 96);
      var d = {
        callTarget: callTarget,
        srcToken: gAddr(h, D), dstToken: gAddr(h, D + 32),
        srcReceivers: gArrAddr(h, D + gOff(h, D + 64)), srcAmounts: gArrU(h, D + gOff(h, D + 96)),
        feeReceivers: gArrAddr(h, D + gOff(h, D + 128)), feeAmounts: gArrU(h, D + gOff(h, D + 160)),
        dstReceiver: gAddr(h, D + 192), amount: gUint(h, D + 224), minReturn: gUint(h, D + 256),
        flags: gUint(h, D + 288), permitLen: Number(gUint(h, D + gOff(h, D + 320)))
      };
      var amount = BigInt(expect.amountRaw), val = BigInt(value || "0");
      var fromTok = normTok(expect.fromToken), toTok = normTok(expect.toToken);
      var native = fromTok === "0".repeat(40);
      var user = String(expect.user).toLowerCase().replace(/^0x/, "");
      if (native ? val !== amount : val !== 0n) return { ok: false, why: "value" };
      if (d.flags & 0x02n) return { ok: false, why: "extra-eth" };
      if (normTok(d.srcToken) !== fromTok) return { ok: false, why: "asset" };
      if (normTok(d.dstToken) !== toTok) return { ok: false, why: "asset-out" };
      if (d.amount !== amount) return { ok: false, why: "amount" };
      if (!(d.dstReceiver === user || d.dstReceiver === "0".repeat(40))) return { ok: false, why: "receiver" };
      if (d.permitLen !== 0) return { ok: false, why: "permit" };
      if (d.minReturn <= 0n) return { ok: false, why: "min" };
      var feeRecv = FEE_RECIPIENT.slice(2).toLowerCase();
      var feeOnDst = (d.flags & 0x40n) !== 0n, inBps = (d.flags & 0x80n) !== 0n;
      if (feeOnDst) return { ok: false, why: "fee-side" };
      if (d.feeReceivers.length !== d.feeAmounts.length) return { ok: false, why: "fee" };
      var fee = 0n;
      for (var i = 0; i < d.feeAmounts.length; i++) fee += inBps ? (amount * d.feeAmounts[i]) / 10000n : d.feeAmounts[i];
      if (d.feeReceivers.some(function (f) { return f !== feeRecv; })) return { ok: false, why: "fee-receiver" };
      if (!d.feeReceivers.length || fee !== amount * BigInt(FEE_BPS) / 10000n) return { ok: false, why: "fee-amount" };
      var simple = (d.flags & 0x20n) !== 0n;
      var sum = d.srcAmounts.reduce(function (a, b) { return a + b; }, 0n);
      if (!simple && !native) {
        if (sum + fee !== amount) return { ok: false, why: "amount" };
        if (d.srcReceivers.some(function (a) { return a !== d.callTarget; })) return { ok: false, why: "src-receiver" };
      }
      if (!simple && native && d.srcAmounts.length && sum + fee !== amount) return { ok: false, why: "amount" };
      return { ok: true };
    } catch (e) { return { ok: false, why: "decode" }; }
  }

  function openModal() { $("sw-modal").hidden = false; $("cf-confirm").focus(); }
  function closeModal() { $("sw-modal").hidden = true; cstatus(""); }

  async function startSwap() {
    if (busy) return;
    var cn = $("sw-fc").value, c = CHAINS[cn], fts = $("sw-ft").value, tts = $("sw-tt").value;
    var ft = c.tokens[fts], tt = c.tokens[tts];
    if (fts === tts) { status(m.same, true); return; }
    var amountRaw = toBase($("sw-amt").value, ft[1]);
    if (!amountRaw) { status(m.badAmount, true); return; }
    busy = true; $("sw-quote").disabled = true; status(m.loading);
    try {
      var rs = await getRoute(c, ft[0], tt[0], amountRaw);
      var tx = null;
      if (account) tx = await build(c, rs, account);
      var outRaw = tx ? tx.amountOut : rs.amountOut;
      last = { c: c, cn: cn, fts: fts, tts: tts, fromTok: ft[0], amountRaw: amountRaw, rs: rs, tx: tx, from: account, at: Date.now() };
      $("sw-preview").textContent = fromBase(outRaw, tt[1]) + " " + tts;
      $("cf-pay").textContent = fromBase(amountRaw, ft[1]) + " " + fts + " (" + cap(cn === "bnb" ? "BNB Chain" : cn) + ")";
      $("cf-recv").textContent = fromBase(outRaw, tt[1]) + " " + tts;
      $("cf-recvto").textContent = account ? account : $("cf-recvto").dataset.none;
      var ex = []; (rs.route || []).forEach(function (p) { p.forEach(function (s) { if (s.exchange && ex.indexOf(s.exchange) < 0) ex.push(s.exchange); }); });
      $("cf-route").textContent = "KyberSwap" + (ex.length ? " \u00b7 " + ex.slice(0, 4).join(", ") : "");
      $("cf-min").textContent = fromBase(BigInt(outRaw) * BigInt(10000 - SLIPPAGE_BPS) / 10000n, tt[1]) + " " + tts;
      var inUsd = Number(rs.amountInUsd), outUsd = Number((tx && tx.amountOutUsd) || rs.amountOutUsd);
      $("cf-impact").textContent = inUsd > 0 && outUsd > 0 ? ((outUsd / inUsd - 1) * 100).toFixed(2) + "%" : "-";
      $("cf-fee").textContent = fromBase(amountRaw * BigInt(FEE_BPS) / 10000n, ft[1]) + " " + fts + " (0.25%)";
      $("cf-feeto").textContent = FEE_RECIPIENT;
      $("cf-gas").textContent = usd(Number(rs.gasUsd || 0) + Number(rs.l1FeeUsd || 0));
      var btn = $("cf-confirm"); btn.disabled = false;
      if (!account) { btn.dataset.mode = "connect"; btn.textContent = m.connect; } else { btn.dataset.mode = "swap"; btn.textContent = btn.dataset.label; }
      status(""); openModal();
    } catch (e) { status(String(e && e.message || e), true); }
    finally { busy = false; $("sw-quote").disabled = false; }
  }

  async function ensureChain(p, id) {
    var hex = "0x" + Number(id).toString(16);
    var cur = await p.request({ method: "eth_chainId" });
    if (String(cur).toLowerCase() === hex) return;
    cstatus(m.switching);
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  }
  async function allowance(p, token, owner) {
    var res = await p.request({ method: "eth_call", params: [{ to: token, data: "0xdd62ed3e" + pad32(owner) + pad32(ROUTER) }, "latest"] });
    try { return BigInt(res); } catch (e) { return 0n; }
  }

  async function confirmSwap() {
    var btn = $("cf-confirm"), p = provider();
    if (!p) { cstatus(m.noWallet, true); return; }
    if (btn.dataset.mode === "connect") {
      try { var accs = await p.request({ method: "eth_requestAccounts" }); account = accs && accs[0] ? String(accs[0]) : null; }
      catch (e) { cstatus(m.rejected, true); return; }
      showWallet();
      if (!account) return;
      closeModal(); await startSwap(); return;
    }
    if (!last) { cstatus(m.stale, true); return; }
    if (Date.now() - last.at > 120000) { cstatus(m.stale, true); return; }
    if (!account || !last.from || last.from.toLowerCase() !== account.toLowerCase()) { cstatus(m.changed, true); return; }
    btn.disabled = true;
    try {
      await ensureChain(p, last.c.id);
      // Rebuild right before signing so the route is fresh, and re-check router, fee and value.
      var rs = await getRoute(last.c, last.fromTok, last.c.tokens[last.tts][0], last.amountRaw);
      var tx = await build(last.c, rs, account);
      if (last.fromTok !== E) {
        var al = await allowance(p, last.fromTok, account);
        if (al !== last.amountRaw) {
          cstatus(m.approving);
          var ah = await p.request({ method: "eth_sendTransaction", params: [{ from: account, to: last.fromTok, data: "0x095ea7b3" + pad32(ROUTER) + last.amountRaw.toString(16).padStart(64, "0"), value: "0x0" }] });
          for (var i = 0; i < 60; i++) {
            await new Promise(function (res) { setTimeout(res, 3000); });
            var rc = await p.request({ method: "eth_getTransactionReceipt", params: [ah] }).catch(function () { return null; });
            if (rc) break;
          }
        }
      }
      cstatus(m.sending);
      var g2 = guardKyber(tx.data, tx.transactionValue || "0", { user: account, fromToken: last.fromTok, toToken: last.c.tokens[last.tts][0], amountRaw: last.amountRaw });
      if (!g2.ok) throw new Error(m.badTarget);
      var params = { from: account, to: ROUTER, data: tx.data, value: hexQty(tx.transactionValue || "0") };
      var hash = await p.request({ method: "eth_sendTransaction", params: [params] });
      var c = last.c; closeModal();
      var el = $("sw-status"); el.className = "status"; el.textContent = m.sent;
      if (/^0x[0-9a-fA-F]{64}$/.test(hash)) { var a = document.createElement("a"); a.href = c.ex + hash; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = hash; el.appendChild(a); } else el.appendChild(document.createTextNode(String(hash)));
      last = null;
    } catch (e) {
      cstatus(e && e.code === 4001 ? m.rejected : String(e && e.message || e).slice(0, 240), true);
    } finally { btn.disabled = false; }
  }

  $("cf-confirm").dataset.label = $("cf-confirm").textContent;
  $("sw-quote").addEventListener("click", startSwap);
  $("cf-confirm").addEventListener("click", confirmSwap);
  $("cf-back").addEventListener("click", function () { closeModal(); last = null; });
  $("sw-modal").addEventListener("click", function (e) { if (e.target === $("sw-modal")) { closeModal(); last = null; } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("sw-modal").hidden) { closeModal(); last = null; } });
  try { var p0 = provider(); if (p0 && p0.on) p0.on("accountsChanged", function (a) { account = a && a[0] ? String(a[0]) : null; showWallet(); reset(); }); } catch (e) {}
  (async function () { var p = provider(); if (!p) return; try { var a = await p.request({ method: "eth_accounts" }); account = a && a[0] ? String(a[0]) : null; showWallet(); } catch (e) {} })();
})();
