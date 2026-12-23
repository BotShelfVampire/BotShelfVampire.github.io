// SwapRoute Pay gift links: builds a normal SwapRoute Pay checkout link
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
  var $ = function (id) { return document.getElementById(id); };
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || "") && !/^0x0{40}$/i.test(a); }
  // Same minimum as the checkout: the 0.25% fee must be at least 1 base unit.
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
  function fillTokens() {
    var c = CHAINS[$("g-chain").value], prev = $("g-token").value; $("g-token").textContent = "";
    Object.keys(c.tokens).forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = t; $("g-token").appendChild(o); });
    if (c.tokens[prev]) $("g-token").value = prev;
  }
  Object.keys(CHAINS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = CHAINS[k].name; $("g-chain").appendChild(o); });
  $("g-chain").value = "base";
  fillTokens();
  function status(msg, err) { var el = $("g-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  $("g-chain").onchange = function () { fillTokens(); $("g-out").hidden = true; };
  $("g-any").onchange = function () { $("g-amt-box").hidden = $("g-any").checked; $("g-out").hidden = true; status(""); };

  function showQr(url) {
    var box = $("g-qr"); box.textContent = ""; box.hidden = true;
    if (typeof qrcode !== "function") return;
    try {
      var qr = qrcode(0, "M"); qr.addData(url); qr.make();
      var doc = new DOMParser().parseFromString(qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true }), "image/svg+xml");
      var svg = doc.documentElement;
      if (!svg || svg.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror, script")) return;
      svg.removeAttribute("width"); svg.removeAttribute("height");
      box.appendChild(document.importNode(svg, true));
      box.hidden = false;
    } catch (e) { box.hidden = true; }
  }

  $("g-make").addEventListener("click", function () {
    var to = $("g-to").value.trim(), cn = $("g-chain").value, tk = $("g-token").value, c = CHAINS[cn];
    if (!isAddr(to)) return status("Enter a valid EVM wallet address (0x followed by 40 hex characters).", true);
    if (!c || !(tk in c.tokens)) return status("Choose a stablecoin.", true);
    var any = $("g-any").checked, amount = "any";
    if (!any) {
      amount = validAmount($("g-amt").value, c.tokens[tk]);
      if (!amount) return status("Enter an amount of at least 0.04.", true);
    }
    var q = new URLSearchParams({ to: to.toLowerCase(), chain: cn, token: tk, amount: amount });
    var label = $("g-label").value.trim().slice(0, 60);
    if (label) q.set("label", label);
    var url = new URL("../?" + q.toString(), location.href).href;
    $("g-link").textContent = url; $("g-open").href = url; $("g-out").hidden = false;
    showQr(url);
    status(any ? "The sender chooses the amount. You receive 99.75% of what the sender sends." : "Sender sends " + amount + " " + tk + ". You receive 99.75% of it.");
  });
  $("g-copy").addEventListener("click", function () {
    var b = $("g-copy"); if (!navigator.clipboard) return;
    navigator.clipboard.writeText($("g-link").textContent).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy link"; }, 1500); }).catch(function () {});
  });
})();
