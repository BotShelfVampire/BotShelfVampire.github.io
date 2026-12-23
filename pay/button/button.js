// SwapRoute Pay website button: builds a plain link to the normal SwapRoute Pay checkout
// (../?to=...&chain=...&token=...&amount=...&label=...). No wallet access, no signing here.
// Payment, fee (0.25%) and transfer checks all happen on the Pay checkout page.
(function () {
  "use strict";
  var CHAINS = {
    base: { name: "Base", tokens: { USDC: 6 } },
    arbitrum: { name: "Arbitrum", tokens: { USDC: 6, USDT: 6 } },
    polygon: { name: "Polygon", tokens: { USDC: 6, USDT: 6 } },
    optimism: { name: "Optimism", tokens: { USDC: 6, USDT: 6 } },
    ethereum: { name: "Ethereum", tokens: { USDC: 6, USDT: 6 } },
    bnb: { name: "BNB Chain", tokens: { USDC: 18, USDT: 18 } },
    avalanche: { name: "Avalanche", tokens: { USDC: 6, USDT: 6 } }
  };
  var STYLE = "display:inline-block;padding:12px 20px;border-radius:12px;background:#7c5cff;color:#ffffff;font:600 16px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-decoration:none";
  var $ = function (id) { return document.getElementById(id); };
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || "") && !/^0x0{40}$/i.test(a); }
  function validAmount(amount, dec) {
    var s = String(amount || "").trim().replace(",", ".");
    if (!/^\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) return null;
    var parts = s.split("."), frac = parts[1] || "";
    if (frac.length > dec) return null;
    var v = BigInt(parts[0] || "0") * (10n ** BigInt(dec)) + BigInt(frac.padEnd(dec, "0") || "0");
    if (v === 0n || v * 25n / 10000n === 0n) return null;
    var i = v / (10n ** BigInt(dec)), f = (v % (10n ** BigInt(dec))).toString().padStart(dec, "0").replace(/0+$/, "");
    return i.toString() + (f ? "." + f : "");
  }
  function escHtml(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function escMd(s) { return String(s).replace(/([\[\]\\])/g, "\\$1"); }
  function fillTokens() {
    var c = CHAINS[$("b-chain").value], prev = $("b-token").value; $("b-token").textContent = "";
    Object.keys(c.tokens).forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = t; $("b-token").appendChild(o); });
    if (c.tokens[prev]) $("b-token").value = prev;
  }
  Object.keys(CHAINS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = CHAINS[k].name; $("b-chain").appendChild(o); });
  $("b-chain").value = "base";
  fillTokens();
  function status(msg, err) { var el = $("b-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  $("b-chain").onchange = function () { fillTokens(); $("b-out").hidden = true; };
  $("b-any").onchange = function () { $("b-amt").disabled = $("b-any").checked; $("b-out").hidden = true; status(""); };

  $("b-make").addEventListener("click", function () {
    var to = $("b-to").value.trim(), cn = $("b-chain").value, tk = $("b-token").value, c = CHAINS[cn];
    if (!isAddr(to)) return status("Enter a valid EVM wallet address (0x followed by 40 hex characters).", true);
    if (!c || !(tk in c.tokens)) return status("Choose a stablecoin.", true);
    var any = $("b-any").checked, amount = "any";
    if (!any) {
      amount = validAmount($("b-amt").value, c.tokens[tk]);
      if (!amount) return status("Enter an amount of at least 0.04.", true);
    }
    var q = new URLSearchParams({ to: to.toLowerCase(), chain: cn, token: tk, amount: amount });
    var label = $("b-label").value.trim().slice(0, 60);
    if (label) q.set("label", label);
    var url = new URL("../?" + q.toString(), location.href).href;
    var text = $("b-text").value.trim().slice(0, 40) || (any ? "Tip with stablecoins" : "Pay with stablecoins");
    var html = '<a href="' + escHtml(url) + '" target="_blank" rel="noopener noreferrer" style="' + STYLE + '">' + escHtml(text) + "</a>";
    $("b-html").value = html;
    $("b-md").value = "[" + escMd(text) + "](" + url.replace(/\(/g, "%28").replace(/\)/g, "%29") + ")";
    var pv = $("b-preview"); pv.href = url; pv.textContent = text; pv.setAttribute("style", STYLE);
    $("b-out").hidden = false;
    status(any ? "The customer chooses the amount. You receive 99.75% of what the customer sends." : "Customer pays " + amount + " " + tk + " on " + c.name + ". You receive 99.75% of it.");
  });
  $("b-copy").addEventListener("click", function () {
    var b = $("b-copy"); if (!navigator.clipboard) return;
    navigator.clipboard.writeText($("b-html").value).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy HTML"; }, 1500); }).catch(function () {});
  });
})();
