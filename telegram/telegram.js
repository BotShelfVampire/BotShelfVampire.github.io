// Telegram Mini App wrapper for the SwapRoute embed. Adjusts layout to Telegram only.
// It does not read wallet keys, does not change the 0.25% fee or its recipients, and signs nothing.
(function () {
  "use strict";
  var ALLOWED = ["from-chain", "from-token", "to-chain", "to-token", "amount", "lang"];
  function applyParams() {
    var w = document.getElementById("sr");
    var q = new URLSearchParams(location.search);
    var tg = window.Telegram && window.Telegram.WebApp;
    if (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param && !q.toString()) {
      try { q = new URLSearchParams(decodeURIComponent(tg.initDataUnsafe.start_param).replace(/_/g, "&").replace(/-/g, "=")); } catch (e) {}
    }
    ALLOWED.forEach(function (k) {
      if (!q.has(k)) return;
      w.setAttribute(k, String(q.get(k)).slice(0, 40));
    });
    if (q.get("lang")) document.documentElement.lang = q.get("lang").slice(0, 10);
  }
  function tgReady() {
    var tg = window.Telegram && window.Telegram.WebApp;
    if (!tg) return;
    try { tg.ready(); tg.expand(); } catch (e) {}
    try {
      if (tg.themeParams && tg.themeParams.bg_color) document.body.style.background = tg.themeParams.bg_color;
      if (tg.themeParams && tg.themeParams.text_color) document.body.style.color = tg.themeParams.text_color;
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { applyParams(); tgReady(); });
  else { applyParams(); tgReady(); }
})();
