// SwapRoute pair pages: prefill the swap panel from the page defaults (data-pair on <body>)
// or from a shared link (?from-chain=&from-token=&to-chain=&to-token=&amount=).
// Only known chains and tokens are accepted. Nothing here changes the fee or its recipient,
// connects a wallet, or signs anything.
(function () {
  "use strict";
  var TOKENS = {
    ethereum: ["ETH", "WETH", "USDC", "USDT"], base: ["ETH", "WETH", "USDC"], arbitrum: ["ETH", "WETH", "USDC", "USDT"],
    optimism: ["ETH", "WETH", "USDC"], polygon: ["POL", "USDC", "WETH"], bnb: ["BNB", "USDC", "USDT"],
    avalanche: ["AVAX", "USDC"], solana: ["SOL", "USDC"]
  };
  var $ = function (id) { return document.getElementById(id); };
  function pick(v, allowed) { v = String(v || "").trim(); if (allowed.indexOf(v.toLowerCase()) >= 0) return v.toLowerCase(); var up = v.toUpperCase(); return allowed.indexOf(up) >= 0 ? up : null; }
  function setSide(chainSel, tokSel, chain, tok) {
    if (chain && TOKENS[chain]) { chainSel.value = chain; chainSel.dispatchEvent(new Event("change")); }
    if (tok && TOKENS[chainSel.value].indexOf(tok) >= 0) { tokSel.value = tok; tokSel.dispatchEvent(new Event("change")); }
  }
  function apply() {
    var d = (document.body.getAttribute("data-pair") || "").split(",");
    var q = new URLSearchParams(location.search);
    var fc = pick(q.get("from-chain"), Object.keys(TOKENS)) || pick(d[0], Object.keys(TOKENS));
    var tc = pick(q.get("to-chain"), Object.keys(TOKENS)) || pick(d[2], Object.keys(TOKENS));
    var ft = fc ? (pick(q.get("from-token"), TOKENS[fc]) || pick(d[1], TOKENS[fc])) : null;
    var tt = tc ? (pick(q.get("to-token"), TOKENS[tc]) || pick(d[3], TOKENS[tc])) : null;
    setSide($("sw-fc"), $("sw-ft"), fc, ft);
    setSide($("sw-tc"), $("sw-tt"), tc, tt);
    var amt = /^\d+(\.\d+)?$/.test(q.get("amount") || "") ? q.get("amount") : d[4];
    if (amt && /^\d+(\.\d+)?$/.test(amt) && amt.length <= 30) { $("sw-amt").value = amt; $("sw-amt").dispatchEvent(new Event("change")); }
    updateShare();
  }
  function shareUrl() {
    var u = new URL(location.href); u.search = ""; u.hash = "";
    u.searchParams.set("from-chain", $("sw-fc").value); u.searchParams.set("from-token", $("sw-ft").value);
    u.searchParams.set("to-chain", $("sw-tc").value); u.searchParams.set("to-token", $("sw-tt").value);
    u.searchParams.set("amount", $("sw-amt").value.trim());
    return u.toString();
  }
  function updateShare() { var a = $("share-link"); if (a) { a.href = shareUrl(); a.textContent = shareUrl(); } }
  ["sw-fc", "sw-tc", "sw-ft", "sw-tt", "sw-amt"].forEach(function (id) { $(id).addEventListener("change", function () { setTimeout(updateShare, 0); }); });
  $("sw-amt").addEventListener("input", function () { setTimeout(updateShare, 0); });
  var btn = $("share-copy");
  if (btn) btn.addEventListener("click", function () {
    var url = shareUrl();
    var done = function () { btn.textContent = btn.dataset.done || "Copied"; setTimeout(function () { btn.textContent = btn.dataset.label; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () {});
  });
  if (btn) btn.dataset.label = btn.textContent;
  apply();
})();
