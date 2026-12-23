// SwapRoute Pay: non-custodial stablecoin payment links.
// The payer signs one transaction in their own wallet: a call to Multicall3.aggregate3Value
// holding two ERC-20 transferFrom calls (payer -> recipient, payer -> fee address).
// Funds move directly wallet to wallet; nothing is held by this page.
// Fee (0.25%) and fee address are fixed here and never read from the URL.
(function () {
  "use strict";
  var FEE_RECIPIENT = "0xa22bbf67c85264e2606e133315858f9567deff8d";
  var FEE_BPS = 25n;
  var MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";
  var AGG3V = "0x174dea71";
  var TRANSFER_FROM = "0x23b872dd";
  var CHAINS = {
    base: { id: 8453, name: "Base", ex: "https://basescan.org/tx/", tokens: { USDC: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6] } },
    arbitrum: { id: 42161, name: "Arbitrum", ex: "https://arbiscan.io/tx/", tokens: { USDC: ["0xaf88d065e77c8cc2239327c5edb3a432268e5831", 6], USDT: ["0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", 6] } },
    polygon: { id: 137, name: "Polygon", ex: "https://polygonscan.com/tx/", tokens: { USDC: ["0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", 6], USDT: ["0xc2132d05d31c914a87c6611c10748aeb04b58e8f", 6] } },
    optimism: { id: 10, name: "Optimism", ex: "https://optimistic.etherscan.io/tx/", tokens: { USDC: ["0x0b2c639c533813f4aa9d7837caf62653d097ff85", 6], USDT: ["0x94b008aa00579c1307b0ef2c499ad98a8ce58e58", 6] } },
    ethereum: { id: 1, name: "Ethereum", ex: "https://etherscan.io/tx/", tokens: { USDC: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", 6], USDT: ["0xdac17f958d2ee523a2206206994597c13d831ec7", 6] } },
    bnb: { id: 56, name: "BNB Chain", ex: "https://bscscan.com/tx/", tokens: { USDC: ["0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", 18], USDT: ["0x55d398326f99059ff775485246999027b3197955", 18] } },
    avalanche: { id: 43114, name: "Avalanche", ex: "https://snowtrace.io/tx/", tokens: { USDC: ["0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e", 6], USDT: ["0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7", 6] } }
  };
  var $ = function (id) { return document.getElementById(id); };
  function pad32(h) { return String(h).replace(/^0x/, "").toLowerCase().padStart(64, "0"); }
  function u256(v) { return BigInt(v).toString(16).padStart(64, "0"); }
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || "") && !/^0x0{40}$/i.test(a); }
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
    if (!isAddr(to)) return cstatus("Enter a valid EVM wallet address (0x followed by 40 hex characters).", true);
    if (!c.tokens[tk]) return cstatus("Choose a stablecoin.", true);
    var amt = toBase($("c-amt").value, c.tokens[tk][1]);
    if (!amt || split(amt).fee === 0n) return cstatus("Enter an amount of at least 0.04.", true);
    var q = new URLSearchParams({ to: to.toLowerCase(), chain: cn, token: tk, amount: fromBase(amt, c.tokens[tk][1]) });
    var memo = $("c-memo").value.trim().slice(0, 60);
    if (memo) q.set("label", memo);
    var url = location.origin + location.pathname + "?" + q.toString();
    $("c-link").textContent = url; $("c-open").href = url; $("c-out").hidden = false;
    var s = split(amt);
    cstatus("Payer sends " + fromBase(amt, c.tokens[tk][1]) + " " + tk + ". You receive " + fromBase(s.recv, c.tokens[tk][1]) + " " + tk + ".");
  });
  $("c-copy").addEventListener("click", function () {
    var b = $("c-copy"); if (!navigator.clipboard) return;
    navigator.clipboard.writeText($("c-link").textContent).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy link"; }, 1500); }).catch(function () {});
  });

  // ---------- checkout ----------
  var qs = new URLSearchParams(location.search);
  if (!qs.has("to")) return;
  $("create").hidden = true; $("checkout").hidden = false;
  var req = null, account = null, approved = false;
  function pstatus(msg, err) { var el = $("p-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  function cfstatus(msg, err) { var el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  (function parse() {
    var to = (qs.get("to") || "").trim(), cn = qs.get("chain") || "", tk = qs.get("token") || "";
    var c = CHAINS[cn];
    if (!isAddr(to) || !c || !c.tokens[tk]) { pstatus("This payment link is invalid. Ask the recipient for a new link.", true); $("p-pay").disabled = true; return; }
    var amt = toBase(qs.get("amount"), c.tokens[tk][1]);
    if (!amt || split(amt).fee === 0n) { pstatus("This payment link has an invalid amount.", true); $("p-pay").disabled = true; return; }
    req = { to: to.toLowerCase(), cn: cn, c: c, tk: tk, token: c.tokens[tk][0], dec: c.tokens[tk][1], amt: amt };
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

  // Encode Multicall3.aggregate3Value((address,bool,uint256,bytes)[]) with two transferFrom calls.
  function transferFromData(from, to, amt) { return TRANSFER_FROM + pad32(from) + pad32(to) + u256(amt); }
  function buildCalldata(payer) {
    var s = split(req.amt);
    var calls = [[req.token, transferFromData(payer, req.to, s.recv)], [req.token, transferFromData(payer, FEE_RECIPIENT, s.fee)]];
    var elems = calls.map(function (c) {
      var bytes = c[1].slice(2), len = bytes.length / 2;
      var padded = bytes + "0".repeat((64 - (bytes.length % 64)) % 64);
      return pad32(c[0]) + u256(0) + u256(0) + u256(128) + u256(len) + padded; // target, allowFailure=false, value=0, bytes
    });
    var offs = "", run = 32 * elems.length;
    elems.forEach(function (e) { offs += u256(run); run += e.length / 2; });
    return AGG3V + u256(32) + u256(elems.length) + offs + elems.join("");
  }

  // Drain guard: decode the calldata and require exactly the two expected transfers.
  function guard(data, value, payer) {
    try {
      if (BigInt(value || "0") !== 0n) return false;
      var raw = String(data).toLowerCase();
      if (raw !== buildCalldata(payer).toLowerCase()) return false;
      var h = raw.slice(10);
      var w = function (i) { return BigInt("0x" + h.slice(i * 2, i * 2 + 64)); };
      if (w(0) !== 32n) return false;
      if (w(32) !== 2n) return false;
      var s = split(req.amt), base = 64;
      var exp = [[req.to, s.recv], [FEE_RECIPIENT, s.fee]];
      for (var i = 0; i < 2; i++) {
        var e = base + Number(w(base + i * 32)); // element offsets are relative to the first offset word
        var target = "0x" + h.slice((e + 12) * 2, (e + 32) * 2);
        if (target !== req.token) return false;
        if (w(e + 32) !== 0n || w(e + 64) !== 0n) return false;
        var b = e + Number(w(e + 96));
        var len = Number(w(b));
        if (len !== 100) return false;
        var cd = h.slice((b + 32) * 2, (b + 32 + 100) * 2);
        if (cd.slice(0, 8) !== TRANSFER_FROM.slice(2)) return false;
        if ("0x" + cd.slice(8 + 24, 8 + 64) !== payer.toLowerCase()) return false;
        if ("0x" + cd.slice(72 + 24, 72 + 64) !== exp[i][0].toLowerCase()) return false;
        if (BigInt("0x" + cd.slice(136, 200)) !== exp[i][1]) return false;
      }
      if (s.recv + s.fee !== req.amt) return false;
      return true;
    } catch (e) { return false; }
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

  $("p-pay").addEventListener("click", async function () {
    if (!req) return;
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
      cfstatus(""); $("p-modal").hidden = false;
    } catch (e) { pstatus(e && e.code === 4001 ? "The request was declined in the wallet." : String(e && e.message || e).slice(0, 200), true); }
  });
  $("cf-back").addEventListener("click", function () { $("p-modal").hidden = true; });

  $("cf-confirm").addEventListener("click", async function () {
    if (!req || !account) return;
    var p = provider(), btn = $("cf-confirm");
    btn.disabled = true;
    try {
      await ensureChain(p);
      var acc = await p.request({ method: "eth_accounts" });
      var payer = acc && acc[0] ? String(acc[0]).toLowerCase() : null;
      if (payer !== account) throw new Error("The connected wallet changed. Go back and press Pay again.");
      var bal = await readWord(p, req.token, "0x70a08231" + pad32(payer));
      if (bal < req.amt) throw new Error("Not enough " + req.tk + " in this wallet on " + req.c.name + ".");
      var allow = await readWord(p, req.token, "0xdd62ed3e" + pad32(payer) + pad32(MULTICALL3));
      if (allow < req.amt) {
        cfstatus("Step 1 of 2: approve " + req.tk + " for this payment in your wallet\u2026");
        // Exact approval for this payment only.
        var adata = "0x095ea7b3" + pad32(MULTICALL3) + u256(req.amt);
        if (allow > 0n && req.token === "0xdac17f958d2ee523a2206206994597c13d831ec7") {
          // Ethereum USDT requires the allowance to be reset to zero before a new approval.
          var zh = await p.request({ method: "eth_sendTransaction", params: [{ from: payer, to: req.token, data: "0x095ea7b3" + pad32(MULTICALL3) + u256(0), value: "0x0" }] });
          await waitTx(p, zh);
        }
        var ah = await p.request({ method: "eth_sendTransaction", params: [{ from: payer, to: req.token, data: adata, value: "0x0" }] });
        await waitTx(p, ah);
      }
      var data = buildCalldata(payer);
      if (!guard(data, "0x0", payer)) throw new Error("Unexpected payment data, so the payment was stopped.");
      cfstatus("Confirm the payment in your wallet\u2026");
      var hash = await p.request({ method: "eth_sendTransaction", params: [{ from: payer, to: MULTICALL3, data: data, value: "0x0" }] });
      $("p-modal").hidden = true;
      var el = $("p-status"); el.className = "status"; el.textContent = "Payment sent: ";
      if (/^0x[0-9a-fA-F]{64}$/.test(hash)) { var a = document.createElement("a"); a.href = req.c.ex + hash; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = hash; el.appendChild(a); }
    } catch (e) {
      cfstatus(e && e.code === 4001 ? "The request was declined in the wallet." : String(e && e.message || e).slice(0, 220), true);
    } finally { btn.disabled = false; }
  });
  async function waitTx(p, hash) {
    for (var i = 0; i < 120; i++) {
      var r = await p.request({ method: "eth_getTransactionReceipt", params: [hash] });
      if (r) { if (r.status && BigInt(r.status) === 0n) throw new Error("The approval failed."); return; }
      await new Promise(function (res) { setTimeout(res, 2500); });
    }
    throw new Error("The approval is still pending. Try again after it confirms.");
  }
  try { var p0 = provider(); if (p0 && p0.on) p0.on("accountsChanged", function (a) { account = a && a[0] ? String(a[0]).toLowerCase() : null; showWallet(); $("p-modal").hidden = true; }); } catch (e) {}
  (async function () { var p = provider(); if (!p) return; try { var a = await p.request({ method: "eth_accounts" }); account = a && a[0] ? String(a[0]).toLowerCase() : null; showWallet(); } catch (e) {} })();
})();
