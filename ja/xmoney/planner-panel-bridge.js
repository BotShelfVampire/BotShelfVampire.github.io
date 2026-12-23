/* planner-panel-bridge.js - copies the X Money planner's amount and pair into the existing
   SwapRoute swap panel (#swap-here, driven by swap.js) on the same page.
   - Adds no elements and no ids. Never clicks Swap or Confirm, never connects a wallet, never signs.
   - Copies only when the planner amount is valid (same strict rules as the fixed planner.js). An invalid
     planner amount leaves the panel untouched.
   - Manual edits in the panel are kept until the planner amount or pair changes again. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var MAP = {
    "base-eth": ["base", "USDC", "base", "WETH"],
    "base-arb": ["base", "USDC", "arbitrum", "USDC"],
    "eth-eth": ["ethereum", "USDC", "ethereum", "ETH"]
  };
  var MAX_AMOUNT = 1e9;
  // Same parsing rules as the fixed planner.js.
  function parseAmount(input) {
    var s = String(input === undefined || input === null ? "" : input).trim().replace(/[\s\u00a0\u202f']/g, "");
    if (!s) return { ok: false };
    if (/^\d{1,3}(,\d{3}){2,}(\.\d+)?$/.test(s) || /^\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(s)) s = s.replace(/[,.]/g, function (c) { return (s.indexOf(",") >= 0 && s.indexOf(".") >= 0 && c === (s.indexOf(",") < s.indexOf(".") ? "," : ".")) ? "" : (s.indexOf(",") >= 0 && s.indexOf(".") >= 0 ? c : ""); });
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, "");
    else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d+,\d+$/.test(s)) {
      if (/^\d{1,3},\d{3}$/.test(s)) return { ok: false };
      s = s.replace(",", ".");
    }
    if (s.charAt(0) === ".") s = "0" + s;
    if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false };
    if ((s.split(".")[1] || "").replace(/0+$/, "").length > 6) return { ok: false };
    var v = Number(s);
    if (!isFinite(v) || v <= 0 || v > MAX_AMOUNT) return { ok: false };
    return { ok: true, text: s };
  }
  function setSel(el, value) {
    if (!el || el.value === value) return false;
    var has = Array.prototype.some.call(el.options, function (o) { return o.value === value; });
    if (!has) return false;
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  var lastKey = null;
  function sync(force) {
    var amt = $("xm-amt"), pair = $("xm-pair"), panel = $("swap-here");
    if (!amt || !pair || !panel || !$("sw-amt") || !$("sw-fc")) return;
    var c = parseAmount(amt.value);
    if (!c.ok) return;
    var m = MAP[pair.value];
    if (!m) return;
    var key = c.text + "|" + pair.value;
    if (!force && key === lastKey) return;
    lastKey = key;
    setSel($("sw-fc"), m[0]);
    setSel($("sw-ft"), m[1]);
    setSel($("sw-tc"), m[2]);
    setSel($("sw-tt"), m[3]);
    var a = $("sw-amt");
    if (a.value !== c.text) {
      a.value = c.text;
      a.dispatchEvent(new Event("input", { bubbles: true }));
      a.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  function later() { setTimeout(function () { sync(false); }, 0); }
  function start() {
    if (!$("swap-here") || !$("xm-amt")) return;
    sync(true);
    var calc = $("xm-calc");
    if (calc) calc.addEventListener("click", later);
    $("xm-amt").addEventListener("keydown", function (ev) { if (ev.key === "Enter") later(); });
    $("xm-amt").addEventListener("change", later);
    $("xm-pair").addEventListener("change", later);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
