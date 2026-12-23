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
  // Strict amount parsing. Returns { ok: true, value, text } or { ok: false, reason }.
  // Never substitutes a default and never caps silently.
  // Accepts "10000", "1.5", ".5", "1,5" (one comma as decimal separator), "1,000,000" / "1.000.000" / "1 000 000"
  // (thousands groups). "1,000" alone is ambiguous and is rejected with a hint.
  var MAX_AMOUNT = 1e9;
  function parseAmount(input) {
    var s = String(input === undefined || input === null ? "" : input).trim().replace(/[\s\u00a0\u202f']/g, "");
    if (!s) return { ok: false, reason: "empty" };
    if (/^\d{1,3}(,\d{3}){2,}(\.\d+)?$/.test(s) || /^\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(s)) s = s.replace(/[,.]/g, function (c, i) { return (s.indexOf(",") >= 0 && s.indexOf(".") >= 0 && c === (s.indexOf(",") < s.indexOf(".") ? "," : ".")) ? "" : (s.indexOf(",") >= 0 && s.indexOf(".") >= 0 ? c : ""); });
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, "");
    else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d+,\d+$/.test(s)) {
      if (/^\d{1,3},\d{3}$/.test(s)) return { ok: false, reason: "ambiguous" };
      s = s.replace(",", ".");
    }
    if (s.charAt(0) === ".") s = "0" + s;
    if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, reason: "invalid" };
    var parts = s.split(".");
    if ((parts[1] || "").replace(/0+$/, "").length > 6) return { ok: false, reason: "decimals" };
    var v = Number(s);
    if (!isFinite(v) || v <= 0) return { ok: false, reason: "invalid" };
    if (v > MAX_AMOUNT) return { ok: false, reason: "toobig" };
    return { ok: true, value: v, text: s };
  }
  function amountCheck() { return parseAmount($("xm-amt").value); }
  var VMSG = {
    en: { empty: "Enter an amount in USD.", invalid: "Enter a valid amount in USD, for example 10000 or 2500.50.", ambiguous: "\"1,000\" is ambiguous. Write 1000 without a separator, or use a dot for decimals.", decimals: "Use at most 6 decimal places.", toobig: "Enter an amount up to 1,000,000,000 USD.", fee: "The quote did not show the 0.25% SwapRoute fee paid to the fixed fee recipient, so it is not shown." },
    ja: { empty: "USD の金額を入力してください。", invalid: "有効な USD 金額を入力してください（例: 10000、2500.50）。", ambiguous: "「1,000」は小数か桁区切りか判断できません。区切りなしの 1000 と書くか、小数にはドットを使ってください。", decimals: "小数は 6 桁までにしてください。", toobig: "1,000,000,000 USD までの金額を入力してください。", fee: "見積もりに、固定の手数料受取先へ支払われる 0.25% の SwapRoute 手数料が確認できないため、表示していません。" },
    zh: { empty: "请输入美元金额。", invalid: "请输入有效的美元金额，例如 10000 或 2500.50。", ambiguous: "“1,000”含义不明确。请写成不带分隔符的 1000，小数请使用小数点。", decimals: "小数最多 6 位。", toobig: "请输入不超过 1,000,000,000 USD 的金额。", fee: "报价中未能确认支付给固定手续费接收方的 0.25% SwapRoute 手续费，因此不予显示。" },
    ko: { empty: "USD 금액을 입력하세요.", invalid: "올바른 USD 금액을 입력하세요(예: 10000, 2500.50).", ambiguous: "\"1,000\"은(는) 소수인지 자릿수 구분인지 알 수 없습니다. 구분자 없이 1000으로 쓰거나 소수에는 점을 사용하세요.", decimals: "소수점은 최대 6자리까지 입력하세요.", toobig: "1,000,000,000 USD 이하의 금액을 입력하세요.", fee: "견적에서 고정 수수료 수령인에게 지급되는 0.25% SwapRoute 수수료를 확인할 수 없어 표시하지 않습니다." },
    es: { empty: "Introduce un importe en USD.", invalid: "Introduce un importe válido en USD, por ejemplo 10000 o 2500.50.", ambiguous: "\"1,000\" es ambiguo. Escribe 1000 sin separador o usa un punto para los decimales.", decimals: "Usa como máximo 6 decimales.", toobig: "Introduce un importe de hasta 1,000,000,000 USD.", fee: "La cotización no mostró la comisión de SwapRoute del 0,25 % pagada al destinatario fijo, así que no se muestra." }
  };
  function vmsg(reason) { var m = VMSG[lang] || VMSG.en; return m[reason] || m.invalid; }
  function amount() { var c = amountCheck(); return c.ok ? c.value : NaN; }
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
  // Read-only fallback when LI.FI (quote and routes) is unavailable, e.g. keyless rate limit.
  // Same-chain: ParaSwap /prices with partnerFeeBps 25 (destAmountAfterFee is net of the 0.25% SwapRoute fee).
  // Base USDC -> Arbitrum USDC: Relay /quote; the 0.25% SwapRoute fee is subtracted from the output here.
  // Nothing is built or signed.
  var PLACEHOLDER = "0x000000000000000000000000000000000000dEaD";
  var FB = {
    en: { ps: "ParaSwap (fallback quote)", relay: "Relay (fallback quote)", fee: "SwapRoute fee (0.25%)" },
    ja: { ps: "ParaSwap（代替の見積もり）", relay: "Relay（代替の見積もり）", fee: "SwapRoute 手数料（0.25%）" },
    zh: { ps: "ParaSwap（备用报价）", relay: "Relay（备用报价）", fee: "SwapRoute 手续费（0.25%）" },
    ko: { ps: "ParaSwap(대체 견적)", relay: "Relay(대체 견적)", fee: "SwapRoute 수수료(0.25%)" },
    es: { ps: "ParaSwap (cotización alternativa)", relay: "Relay (cotización alternativa)", fee: "Comisión de SwapRoute (0,25 %)" }
  };
  async function fallbackQuote(pk, p, a) {
    var amt = toBase(a, 6), L = FB[lang] || FB.en;
    if (pk === "base-arb") {
      var r = await fetch("https://api.relay.link/quote", { method: "POST", headers: { "content-type": "application/json" }, referrerPolicy: "no-referrer", body: JSON.stringify({ user: PLACEHOLDER, recipient: PLACEHOLDER, originChainId: 8453, destinationChainId: 42161, originCurrency: p.from[1], destinationCurrency: p.to, amount: amt, tradeType: "EXACT_INPUT" }) });
      if (!r.ok) throw new Error("fallback");
      var j = await r.json(), d = j.details || {};
      if (!d.currencyOut || !d.currencyOut.amount) throw new Error("fallback");
      var gross = BigInt(d.currencyOut.amount), net = gross - gross * 25n / 10000n;
      var inUsd = Number(d.currencyIn && d.currencyIn.amountUsd), outUsd = Number(d.currencyOut.amountUsd) * 0.9975;
      var minGross = d.currencyOut.minimumAmount ? BigInt(d.currencyOut.minimumAmount) : gross * 9950n / 10000n;
      return { fallback: true, feeLabel: L.fee, feeUSD: isFinite(inUsd) ? inUsd * 0.0025 : NaN, tool: L.relay, estimate: { toAmount: net.toString(), toAmountMin: (minGross - minGross * 25n / 10000n).toString(), fromAmountUSD: inUsd, toAmountUSD: outUsd, gasCosts: [] } };
    }
    var chain = pk === "eth-eth" ? "1" : "8453";
    var dest = pk === "eth-eth" ? "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" : p.to;
    var qs = new URLSearchParams({ srcToken: p.from[1], destToken: dest, srcDecimals: "6", destDecimals: String(p.dec), amount: amt, side: "SELL", network: chain, partner: "swaproute", partnerAddress: FEE, partnerFeeBps: "25" });
    var r2 = await fetch("https://api.paraswap.io/prices?" + qs.toString(), { headers: { accept: "application/json" }, referrerPolicy: "no-referrer" });
    if (!r2.ok) throw new Error("fallback");
    var pr = (await r2.json()).priceRoute;
    if (!pr || !pr.destAmount) throw new Error("fallback");
    var netOut = pr.destAmountAfterFee || pr.destAmount;
    var ratio = Number(BigInt(netOut) * 1000000n / BigInt(pr.destAmount)) / 1000000;
    return { fallback: true, fallbackKind: "paraswap", partnerFee: pr.partnerFee, partner: pr.partner, feeLabel: L.fee, feeUSD: Number(pr.srcUSD) * 0.0025, tool: L.ps, estimate: { toAmount: netOut, toAmountMin: (BigInt(netOut) * 9950n / 10000n).toString(), fromAmountUSD: Number(pr.srcUSD), toAmountUSD: Number(pr.destUSD) * ratio, gasCosts: pr.gasCostUSD ? [{ amountUSD: pr.gasCostUSD }] : [] } };
  }
  async function quote() {
    var my = ++seq;
    var a = amount(), pk = pair(), p = PAIRS[pk];
    var st = $("xm-status"); st.textContent = I.loading || ""; st.className = "status";
    ["r-send","r-recv","r-cost","r-fee","r-gas","r-min","r-route"].forEach(function (id) { $(id).textContent = "-"; });
    $("xm-be").textContent = "";
    lastCost = null;
    var qs = new URLSearchParams({ fromChain: p.from[0], toChain: p.toChain, fromToken: p.from[1], toToken: p.to, fromAmount: toBase(a, 6), fromAddress: FEE });
    qs.set("distributionFees[0][receiver]", FEE);
    qs.set("distributionFees[0][percentage]", "0.0025");
    try {
      var j;
      try { j = await getQuote(qs, p, a); } catch (e0) { j = await fallbackQuote(pk, p, a); }
      if (my !== seq) return;
      var e = j.estimate;
      var fromUSD = Number(e.fromAmountUSD), toUSD = Number(e.toAmountUSD);
      $("r-send").textContent = num(a, 2) + " USDC";
      $("r-recv").textContent = num(fromBase(e.toAmount, p.dec), p.dec === 6 ? 2 : 6) + " " + p.sym + (isFinite(toUSD) ? " (" + usd(toUSD) + ")" : "");
      $("r-min").textContent = num(fromBase(e.toAmountMin, p.dec), p.dec === 6 ? 2 : 6) + " " + p.sym;
      var feeOk = false, feeText = "-";
      if (j.fallback) {
        // ParaSwap reports the partner fee in percent; the recipient is the partnerAddress sent in the request (the pinned FEE).
        // Relay does not carry a SwapRoute fee, so a Relay fallback cannot confirm the 0.25% fee and is not shown.
        if (j.fallbackKind === "paraswap" && Math.abs(Number(j.partnerFee) - 0.25) < 1e-9) { feeOk = true; feeText = isFinite(j.feeUSD) ? usd(j.feeUSD) : "0.25%"; }
      } else {
        var dist = (e.feeCosts || []).filter(function (f) { return f.name === "Distributions"; })[0];
        var recips = (dist && dist.feeSplit && dist.feeSplit.recipients) || [];
        var pinned = recips.some(function (x) { return String(x.walletAddress || "").toLowerCase() === FEE.toLowerCase(); });
        if (dist && pinned && Math.abs(Number(dist.percentage) - 0.0025) < 1e-9 && BigInt(dist.amount || "0") > 0n) { feeOk = true; feeText = usd(Number(dist.amountUSD)); }
      }
      if (!feeOk) {
        ["r-send","r-recv","r-cost","r-fee","r-gas","r-min","r-route"].forEach(function (id) { $(id).textContent = "-"; });
        $("xm-be").textContent = "";
        st.textContent = vmsg("fee"); st.className = "status err";
        return;
      }
      $("r-fee").textContent = feeText;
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
    var c = amountCheck();
    if (c.ok) u.searchParams.set("amount", c.text);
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
  function showAmountError(reason) {
    ++seq;
    ["l-4","l-6","l-inst","r-send","r-recv","r-cost","r-fee","r-gas","r-min","r-route"].forEach(function (id) { $(id).textContent = "-"; });
    $("xm-be").textContent = "";
    var st = $("xm-status"); st.textContent = vmsg(reason); st.className = "status err";
    $("xm-amt").setAttribute("aria-invalid", "true");
  }
  function run() {
    var c = amountCheck();
    if (!c.ok) { showAmountError(c.reason); return; }
    $("xm-amt").removeAttribute("aria-invalid");
    left(); syncUrl(); quote();
  }
  function readUrl() {
    var q = new URLSearchParams(location.search);
    if (q.has("amount")) $("xm-amt").value = String(q.get("amount")).slice(0, 40);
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
