(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var I = {};
  try { I = JSON.parse(document.body.getAttribute("data-i18n") || "{}"); } catch (e) {}
  // Fee recipient is fixed here, used only as the quote's fromAddress placeholder. No wallet is connected on this page.
  var FEE = "0xa22BbF67c85264e2606E133315858f9567DEfF8D";
  var USDC = {
    base: ["8453", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6],
    arb: ["42161", "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", 6],
    eth: ["1", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6]
  };
  var PAIRS = {
    "base-eth": { from: USDC.base, toChain: "8453", to: "0x4200000000000000000000000000000000000006", dec: 18, sym: "WETH" },
    "base-arb": { from: USDC.base, toChain: "42161", to: USDC.arb[1], dec: 6, sym: "USDC" },
    "eth-eth": { from: USDC.eth, toChain: "1", to: "0x0000000000000000000000000000000000000000", dec: 18, sym: "ETH" }
  };
  var lang = document.body.getAttribute("data-lang") || "en";
  var loc = { en: "en-US", ja: "ja-JP", zh: "zh-CN", ko: "ko-KR", es: "es-ES" }[lang] || "en-US";
  function usd(n) { return isFinite(n) ? new Intl.NumberFormat(loc, { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n) : "-"; }
  function num(n, d) { return isFinite(n) ? new Intl.NumberFormat(loc, { maximumFractionDigits: d }).format(n) : "-"; }
  function amount() {
    var v = parseFloat(String($("xm-amt").value).replace(/[,\s]/g, ""));
    if (!isFinite(v) || v <= 0) v = 10000;
    if (v > 1e9) v = 1e9;
    return v;
  }
  function days() { var d = parseInt($("xm-days").value, 10); return [30, 90, 365].indexOf(d) >= 0 ? d : 365; }
  function pair() { var p = $("xm-pair").value; return PAIRS[p] ? p : "base-eth"; }
  // Published X Money rates: 4.00% standard; 6.00% on the first $150,000 if eligible, 4.00% above.
  function earn4(a, d) { return a * 0.04 * d / 365; }
  function earn6(a, d) { var top = Math.min(a, 150000), rest = Math.max(0, a - 150000); return (top * 0.06 + rest * 0.04) * d / 365; }
  function instant(a) { return Math.max(0.25, a * 0.0175); }
  function left() {
    var a = amount(), d = days();
    $("l-4").textContent = usd(earn4(a, d));
    $("l-6").textContent = usd(earn6(a, d));
    $("l-inst").textContent = usd(instant(a));
  }
  function fromBase(raw, dec) {
    var s = BigInt(raw).toString().padStart(dec + 1, "0");
    return Number(s.slice(0, s.length - dec) + "." + s.slice(s.length - dec));
  }
  function toBase(a, dec) {
    var s = a.toFixed(dec);
    return BigInt(s.replace(".", "")).toString();
  }
  var seq = 0, lastCost = null;
  // Same LI.FI endpoints as the SwapRoute swap panel: /v1/quote, then /v1/advanced/routes if the quote endpoint fails.
  async function getQuote(qs, p, a) {
    var r = await fetch("https://li.quest/v1/quote?" + qs.toString(), { headers: { accept: "application/json" }, referrerPolicy: "no-referrer" }).catch(function () { return null; });
    if (r && r.ok) { var j = await r.json().catch(function () { return {}; }); if (j.estimate) return j; }
    var body = { fromChainId: Number(p.from[0]), toChainId: Number(p.toChain), fromTokenAddress: p.from[1], toTokenAddress: p.to, fromAmount: toBase(a, 6), fromAddress: FEE, options: { order: "RECOMMENDED", distributionFees: [{ receiver: FEE, percentage: 0.0025 }] } };
    var r2 = await fetch("https://li.quest/v1/advanced/routes", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), referrerPolicy: "no-referrer" });
    var j2 = await r2.json().catch(function () { return {}; });
    if (!r2.ok || !j2.routes || !j2.routes.length) throw new Error("quote");
    var best = j2.routes.filter(function (x) { return (x.tags || []).indexOf("RECOMMENDED") >= 0; })[0] || j2.routes[0];
    var step = best.steps && best.steps[0] ? best.steps[0] : best;
    var e = step.estimate || best;
    if (!e.toAmountMin && best.toAmountMin) e.toAmountMin = best.toAmountMin;
    return { estimate: e, tool: step.tool || best.tool, includedSteps: step.includedSteps || [] };
  }
  async function quote() {
    var my = ++seq;
    var a = amount(), p = PAIRS[pair()];
    var st = $("xm-status"); st.textContent = I.loading || ""; st.className = "status";
    ["r-send","r-recv","r-cost","r-fee","r-gas","r-min","r-route"].forEach(function (id) { $(id).textContent = "-"; });
    $("xm-be").textContent = "";
    lastCost = null;
    var qs = new URLSearchParams({ fromChain: p.from[0], toChain: p.toChain, fromToken: p.from[1], toToken: p.to, fromAmount: toBase(a, 6), fromAddress: FEE });
    qs.set("distributionFees[0][receiver]", FEE);
    qs.set("distributionFees[0][percentage]", "0.0025");
    try {
      var j = await getQuote(qs, p, a);
      var e = j.estimate;
      var fromUSD = Number(e.fromAmountUSD), toUSD = Number(e.toAmountUSD);
      $("r-send").textContent = num(a, 2) + " USDC";
      $("r-recv").textContent = num(fromBase(e.toAmount, p.dec), p.dec === 6 ? 2 : 6) + " " + p.sym + (isFinite(toUSD) ? " (" + usd(toUSD) + ")" : "");
      $("r-min").textContent = num(fromBase(e.toAmountMin, p.dec), p.dec === 6 ? 2 : 6) + " " + p.sym;
      var dist = (e.feeCosts || []).filter(function (f) { return f.name === "Distributions"; })[0];
      $("r-fee").textContent = dist ? usd(Number(dist.amountUSD)) : "-";
      $("r-gas").textContent = e.gasCosts && e.gasCosts.length ? usd(e.gasCosts.reduce(function (s, g) { return s + Number(g.amountUSD || 0); }, 0)) : "-";
      var cross = (j.includedSteps || []).filter(function (s) { return s.type === "cross"; })[0];
      $("r-route").textContent = (cross && cross.tool) || j.tool || "-";
      if (isFinite(fromUSD) && isFinite(toUSD) && fromUSD > 0) {
        var cost = fromUSD - toUSD;
        var gas = e.gasCosts && e.gasCosts.length ? e.gasCosts.reduce(function (s, g) { return s + Number(g.amountUSD || 0); }, 0) : 0;
        lastCost = cost + gas;
        $("r-cost").textContent = usd(lastCost) + " (" + (lastCost / fromUSD * 100).toFixed(2) + "%)";
        var perDay = a * 0.04 / 365;
        if (perDay > 0) $("xm-be").textContent = (I.be || "") + " " + num(Math.max(0, lastCost) / perDay, 1) + " " + ((I.days) || "");
      }
      st.textContent = "";
    } catch (err) {
      if (my !== seq) return;
      st.textContent = I.err || ""; st.className = "status err";
    }
  }
  function shareUrl() {
    var u = new URL(location.href);
    u.search = ""; u.hash = "";
    u.searchParams.set("amount", String(amount()));
    u.searchParams.set("days", String(days()));
    u.searchParams.set("pair", pair());
    return u.toString();
  }
  function syncUrl() { try { history.replaceState(null, "", shareUrl()); } catch (e) {} updatePost(); }
  function updatePost() {
    var a = $("xm-post"); if (!a) return;
    var text = "X Money cash planner: " + num(amount(), 2) + " USD, keep in X Money or swap USDC on SwapRoute (live quote).";
    a.href = "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(shareUrl());
  }
  function run() { left(); syncUrl(); quote(); }
  function readUrl() {
    var q = new URLSearchParams(location.search);
    var a = parseFloat(q.get("amount") || ""); if (isFinite(a) && a > 0) $("xm-amt").value = String(Math.min(a, 1e9));
    var d = q.get("days"); if (["30", "90", "365"].indexOf(d) >= 0) $("xm-days").value = d;
    var p = q.get("pair"); if (p && PAIRS[p]) $("xm-pair").value = p;
  }
  $("xm-calc").addEventListener("click", run);
  $("xm-amt").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); run(); } });
  $("xm-days").addEventListener("change", run);
  $("xm-pair").addEventListener("change", run);
  $("xm-share").addEventListener("click", function () {
    var u = shareUrl(); syncUrl();
    var done = function () { $("xm-share-status").textContent = I.shared || ""; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, function () { $("xm-share-status").textContent = u; });
    else $("xm-share-status").textContent = u;
  });
  readUrl();
  run();
})();
