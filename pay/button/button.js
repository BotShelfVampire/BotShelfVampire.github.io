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
    avalanche: { name: "Avalanche", tokens: { USDC: 6, USDT: 6 } },
    solana: { solana: true, name: "Solana", tokens: { USDC: 6, SOL: 9 } },
    ton: { ton: true, name: "TON", tokens: { TON: 9 } },
    bitcoin: { bitcoin: true, name: "Bitcoin", tokens: { BTC: 8 } },
    sui: { sui: true, name: "Sui", tokens: { SUI: 9 } },
    cosmos: { cosmos: true, name: "Cosmos Hub", tokens: { ATOM: 6 } },
    aptos: { aptos: true, name: "Aptos", tokens: { APT: 8 } },
    litecoin: { litecoin: true, name: "Litecoin", tokens: { LTC: 8 } }
  };
  var STYLE = "display:inline-block;padding:12px 20px;border-radius:12px;background:#7c5cff;color:#ffffff;font:600 16px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-decoration:none";
  var $ = function (id) { return document.getElementById(id); };
  // Messages: English by default; a localized page sets window.SR_BUTTON_I18N before the user acts.
  var EN = { bad_addr: "Enter a valid EVM wallet address (0x followed by 40 hex characters).", bad_sol: "Enter a valid Solana wallet address.", bad_ton: "Enter a valid TON wallet address.", bad_btc: "Enter a valid Bitcoin address.", bad_sui: "Enter a valid Sui address.", bad_atom: "Enter a valid Cosmos Hub address (cosmos1...).", bad_apt: "Enter a valid Aptos address.", bad_ltc: "Enter a valid Litecoin address.", bad_token: "Choose a stablecoin.", dust_ltc: "Enter an amount of at least 0.4 LTC so the 0.25% fee is above the Litecoin dust limit.", dust_btc: "Enter an amount of at least 0.002184 BTC so the 0.25% fee is above the Bitcoin dust limit.", bad_amt: "Enter an amount of at least 0.04.", tip: "Tip with stablecoins", pay: "Pay with stablecoins", ok_any: "The customer chooses the amount. You receive 99.75% of what the customer sends.", ok_fixed: "Customer pays {a} {t} on {c}. You receive 99.75% of it.", copied: "Copied", copy: "Copy HTML" };
  function T(k, v) { var d = window.SR_BUTTON_I18N || {}, m = (typeof d[k] === "string" ? d[k] : EN[k]); v = v || {}; return m.replace(/\{(a|t|c)\}/g, function (_, n) { return v[n]; }); }
  // Works from /pay/button/ and from localized /pay/button/<lang>/.
  var CHECKOUT = new URL(location.pathname.indexOf("/pay/button/") >= 0 ? location.pathname.split("/pay/button/")[0] + "/pay/" : "../", location.href);
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || "") && !/^0x0{40}$/i.test(a); }
  // Solana address: base58 of exactly 32 bytes (case-sensitive, never lowercased).
  function isSolAddr(a) {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || "")) return false;
    var A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", n = 0n;
    for (var i = 0; i < a.length; i++) n = n * 58n + BigInt(A.indexOf(a[i]));
    var bytes = 0; while (n > 0n) { bytes++; n >>= 8n; }
    var lead = 0; while (lead < a.length && a[lead] === "1") lead++;
    return lead + bytes === 32 && a !== "11111111111111111111111111111111";
  }
  // TON address: user-friendly 48 chars, CRC16 ok, workchain 0, mainnet, not the zero address (case-sensitive, never lowercased).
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
      var zero = true; for (var k = 2; k < 34; k++) if (b.charCodeAt(k) !== 0) zero = false;
      return !zero;
    } catch (e) { return false; }
  }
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
    var sol = !!(c && c.solana), ton = !!(c && c.ton);
    var btcn = !!(c && c.bitcoin), btcOk = !!(window.SR_BTC_ADDR && window.SR_BTC_ADDR.ok(to));
    var suin = !!(c && c.sui), suiOk = !!(window.SR_SUI_ADDR && window.SR_SUI_ADDR.ok(to));
    var atomn = !!(c && c.cosmos), atomOk = !!(window.SR_ATOM_ADDR && window.SR_ATOM_ADDR.ok(to));
    var aptn = !!(c && c.aptos), aptOk = !!(window.SR_APT_ADDR && window.SR_APT_ADDR.ok(to));
    var ltcn = !!(c && c.litecoin), ltcOk = !!(window.SR_LTC_ADDR && window.SR_LTC_ADDR.ok(to));
    if (ltcn ? !ltcOk : aptn ? !aptOk : atomn ? !atomOk : suin ? !suiOk : btcn ? !btcOk : ton ? !isTonAddr(to) : sol ? !isSolAddr(to) : !isAddr(to)) return status(ltcn ? T("bad_ltc") : aptn ? T("bad_apt") : atomn ? T("bad_atom") : suin ? T("bad_sui") : btcn ? T("bad_btc") : ton ? T("bad_ton") : sol ? T("bad_sol") : T("bad_addr"), true);
    if (!c || !(tk in c.tokens)) return status(T("bad_token"), true);
    var any = $("b-any").checked, amount = "any";
    if (!any) {
      amount = validAmount($("b-amt").value, c.tokens[tk]);
      if (!amount) return status(T("bad_amt"), true);
      if (ltcn && Math.round(parseFloat(amount) * 1e8) * 25 / 10000 < 100000) return status(T("dust_ltc"), true);
      if (btcn && Math.round(parseFloat(amount) * 1e8) * 25 / 10000 < 546) return status(T("dust_btc"), true);
    }
    var q = new URLSearchParams({ to: ltcn ? window.SR_LTC_ADDR.norm(to) : aptn ? window.SR_APT_ADDR.norm(to) : atomn ? to : suin ? window.SR_SUI_ADDR.norm(to) : btcn ? window.SR_BTC_ADDR.norm(to) : (sol || ton) ? to : to.toLowerCase(), chain: cn, token: tk, amount: amount });
    var pgLang = (document.documentElement.lang || "").slice(0, 2).toLowerCase();
    if (["ja", "zh", "ko", "es"].indexOf(pgLang) >= 0) q.set("lang", pgLang);
    var label = $("b-label").value.trim().slice(0, 60);
    if (label) q.set("label", label);
    var url = new URL("?" + q.toString(), CHECKOUT).href;
    var text = $("b-text").value.trim().slice(0, 40) || (any ? T("tip") : T("pay"));
    var html = '<a href="' + escHtml(url) + '" target="_blank" rel="noopener noreferrer" style="' + STYLE + '">' + escHtml(text) + "</a>";
    $("b-html").value = html;
    $("b-md").value = "[" + escMd(text) + "](" + url.replace(/\(/g, "%28").replace(/\)/g, "%29") + ")";
    var pv = $("b-preview"); pv.href = url; pv.textContent = text; pv.setAttribute("style", STYLE);
    $("b-out").hidden = false;
    status(any ? T("ok_any") : T("ok_fixed", { a: amount, t: tk, c: c.name }));
  });
  $("b-copy").addEventListener("click", function () {
    var b = $("b-copy"); if (!navigator.clipboard) return;
    navigator.clipboard.writeText($("b-html").value).then(function () { b.textContent = T("copied"); setTimeout(function () { b.textContent = T("copy"); }, 1500); }).catch(function () {});
  });
})();
