// Homepage swap widget. Non-custodial: builds nothing locally, asks LI.FI for a quote and
// hands the unsigned transaction to the user's own injected EVM wallet for review and signing.
// Fee recipients are fixed here and are never read from the URL, cookies or storage.
(function () {
  "use strict";
  var E = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
  var FEE = Object.freeze({ evm: "0xa22BbF67c85264e2606E133315858f9567DEfF8D", solana: "27f9r4obVczWnFMiUxq34jMN5eve5CuNTWYhY7EyCQsR" });
  var FEE_PCT = "0.0025";
  var LIFI_EVM_DIAMOND = "0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae"; // LI.FI diamond, same on supported EVM chains
  var CHAINS = {
    ethereum: { key: "1", family: "evm", tokens: { ETH: [E, 18], WETH: ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", 18], USDC: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6], USDT: ["0xdAC17F958D2ee523a2206206994597C13D831ec7", 6] } },
    base: { key: "8453", family: "evm", tokens: { ETH: [E, 18], WETH: ["0x4200000000000000000000000000000000000006", 18], USDC: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6] } },
    arbitrum: { key: "42161", family: "evm", tokens: { ETH: [E, 18], WETH: ["0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", 18], USDC: ["0xaf88d065e77c8cC2239327C5EDb3A432268e5831", 6], USDT: ["0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", 6] } },
    optimism: { key: "10", family: "evm", tokens: { ETH: [E, 18], WETH: ["0x4200000000000000000000000000000000000006", 18], USDC: ["0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", 6] } },
    polygon: { key: "137", family: "evm", tokens: { POL: [E, 18], USDC: ["0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", 6], WETH: ["0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", 18] } },
    bnb: { key: "56", family: "evm", tokens: { BNB: [E, 18], USDC: ["0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", 18], USDT: ["0x55d398326f99059fF775485246999027B3197955", 18] } },
    avalanche: { key: "43114", family: "evm", tokens: { AVAX: [E, 18], USDC: ["0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", 6] } },
    solana: { key: "SOL", family: "solana", tokens: { SOL: ["11111111111111111111111111111111", 9], USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6] } }
  };
  var $ = function (id) { return document.getElementById(id); };
  var lang = (document.documentElement.lang || "en").slice(0, 2);
  var MSG = {
    en: { idle: "", loading: "Requesting live quote from LI.FI…", ready: "Quote ready. Review it, then connect a wallet to swap.", noWallet: "No EVM wallet extension found in this browser.", connected: "Wallet connected: ", wrongChain: "Switching wallet to the source chain…", sol: "Solana routes are quote-only on this page.", needQuote: "Get a quote first.", feeMissing: "The quote did not include the expected distribution fee. Swap disabled.", badTarget: "Unexpected transaction target. Swap disabled.", approving: "Approve the token in your wallet…", sending: "Confirm the swap in your wallet…", sent: "Transaction sent: ", rejected: "The request was rejected in the wallet.", quotedFor: "This quote was made for a different address. Get a new quote.", connectFirst: "Quote shown. To swap, connect your wallet (or enter your address) and press Get quote again.", txLater: "Quote shown. LI.FI did not return a signable transaction right now; retry in a few minutes." },
    ja: { idle: "", loading: "LI.FI から最新の見積もりを取得しています…", ready: "見積もりが届きました。内容を確認し、ウォレットを接続してスワップしてください。", noWallet: "このブラウザに EVM ウォレット拡張が見つかりません。", connected: "接続したウォレット: ", wrongChain: "ウォレットを送信元チェーンに切り替えています…", sol: "このページでは Solana ルートは見積もりのみです。", needQuote: "先に見積もりを取得してください。", feeMissing: "見積もりに所定の分配手数料が含まれていません。スワップを無効にしました。", badTarget: "想定外の送信先コントラクトです。スワップを無効にしました。", approving: "ウォレットでトークンの承認を行ってください…", sending: "ウォレットでスワップを承認してください…", sent: "トランザクションを送信しました: ", rejected: "ウォレットでリクエストが拒否されました。", quotedFor: "この見積もりは別のアドレス向けです。見積もりを取り直してください。", connectFirst: "見積もりを表示しました。スワップするには、ウォレットを接続する（またはアドレスを入力する）してから、もう一度「見積もりを取得」を押してください。", txLater: "見積もりを表示しました。現在 LI.FI から署名用トランザクションが返っていません。数分後に再度お試しください。", },
    zh: { idle: "", loading: "正在从 LI.FI 获取实时报价…", ready: "报价已就绪。请核对后连接钱包进行兑换。", noWallet: "此浏览器中未找到 EVM 钱包扩展。", connected: "已连接钱包：", wrongChain: "正在将钱包切换到源链…", sol: "本页面的 Solana 路由仅提供报价。", needQuote: "请先获取报价。", feeMissing: "报价中未包含预期的分配手续费，已禁用兑换。", badTarget: "交易目标合约异常，已禁用兑换。", approving: "请在钱包中授权该代币…", sending: "请在钱包中确认兑换…", sent: "交易已发送：", rejected: "请求在钱包中被拒绝。", quotedFor: "此报价针对的是另一个地址，请重新获取报价。", connectFirst: "已显示报价。如需兑换，请连接钱包（或输入您的地址），然后再次点击“获取报价”。", txLater: "已显示报价。LI.FI 目前未返回可签名的交易，请几分钟后重试。", },
    ko: { idle: "", loading: "LI.FI에서 실시간 견적을 요청하는 중…", ready: "견적이 도착했습니다. 내용을 확인한 뒤 지갑을 연결해 스왑하세요.", noWallet: "이 브라우저에서 EVM 지갑 확장 프로그램을 찾을 수 없습니다.", connected: "연결된 지갑: ", wrongChain: "지갑을 출발 체인으로 전환하는 중…", sol: "이 페이지에서 Solana 경로는 견적만 제공합니다.", needQuote: "먼저 견적을 받으세요.", feeMissing: "견적에 예상 분배 수수료가 포함되어 있지 않습니다. 스왑을 비활성화했습니다.", badTarget: "예상치 못한 트랜잭션 대상입니다. 스왑을 비활성화했습니다.", approving: "지갑에서 토큰을 승인하세요…", sending: "지갑에서 스왑을 확인하세요…", sent: "트랜잭션 전송됨: ", rejected: "지갑에서 요청이 거부되었습니다.", quotedFor: "이 견적은 다른 주소로 作成되었습니다. 견적을 다시 받으세요.", connectFirst: "견적을 표시했습니다. 스왑하려면 지갑을 연결하거나 주소를 입력한 뒤 견적 받기를 다시 누르세요.", txLater: "견적을 표시했습니다. 현재 LI.FI가 서명 가능한 트랜잭션을 반환하지 않았습니다. 몇 분 후 다시 시도하세요.", },
    es: { idle: "", loading: "Solicitando cotización en vivo a LI.FI…", ready: "Cotización lista. Revísala y conecta una wallet para hacer el swap.", noWallet: "No se encontró ninguna extensión de wallet EVM en este navegador.", connected: "Wallet conectada: ", wrongChain: "Cambiando la wallet a la cadena de origen…", sol: "En esta página las rutas de Solana son solo cotización.", needQuote: "Primero obtén una cotización.", feeMissing: "La cotización no incluyó la comisión de distribución esperada. Swap deshabilitado.", badTarget: "Destino de transacción inesperado. Swap deshabilitado.", approving: "Aprueba el token en tu wallet…", sending: "Confirma el swap en tu wallet…", sent: "Transacción enviada: ", rejected: "La solicitud fue rechazada en la wallet.", quotedFor: "Esta cotización se hizo para otra dirección. Pide una nueva cotización.", connectFirst: "Cotización mostrada. Para hacer el swap, conecta tu wallet (o escribe tu dirección) y pulsa Obtener cotización de nuevo.", txLater: "Cotización mostrada. LI.FI no devolvió una transacción firmable ahora; inténtalo de nuevo en unos minutos.", },
  };
  MSG.ko.quotedFor = "이 견적은 다른 주소로 생성되었습니다. 견적을 다시 받으세요.";
  var m = MSG[lang] || MSG.en;
  function status(msg, err) { var el = $("sw-status"); el.textContent = msg; el.className = err ? "status err" : "status"; }
  function fillChains(sel) { Object.keys(CHAINS).forEach(function (c) { var o = document.createElement("option"); o.value = c; o.textContent = c; sel.appendChild(o); }); }
  function fillTokens(chainSel, tokSel, prefer) {
    var toks = Object.keys(CHAINS[chainSel.value].tokens), keep = prefer || tokSel.value;
    tokSel.textContent = "";
    toks.forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = t; tokSel.appendChild(o); });
    if (toks.indexOf(keep) >= 0) tokSel.value = keep;
  }
  fillChains($("sw-fc")); fillChains($("sw-tc"));
  $("sw-fc").value = "base"; $("sw-tc").value = "arbitrum";
  fillTokens($("sw-fc"), $("sw-ft"), "USDC"); fillTokens($("sw-tc"), $("sw-tt"), "WETH");
  function reset() { last = null; $("sw-send").disabled = true; $("sw-out").hidden = true; status(""); }
  $("sw-fc").onchange = function () { fillTokens($("sw-fc"), $("sw-ft")); reset(); };
  $("sw-tc").onchange = function () { fillTokens($("sw-tc"), $("sw-tt")); reset(); };
  ["sw-ft", "sw-tt", "sw-amt", "sw-addr"].forEach(function (id) { $(id).addEventListener("input", reset); });

  function toBase(amount, dec) {
    var s = String(amount).trim();
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Enter a positive decimal amount.");
    var parts = s.split("."), f = parts[1] || "";
    if (f.length > dec) throw new Error("Too many decimal places for this token.");
    var v = BigInt(parts[0]) * (10n ** BigInt(dec)) + BigInt((f + "0".repeat(dec)).slice(0, dec) || "0");
    if (v <= 0n) throw new Error("Amount must be greater than zero.");
    return v.toString();
  }
  function fromBase(raw, dec) {
    if (raw === undefined || raw === null) return "-";
    var v = BigInt(raw), b = 10n ** BigInt(dec);
    var f = (v % b).toString().padStart(dec, "0").replace(/0+$/, "");
    return (v / b).toString() + (f ? "." + f.slice(0, 8) : "");
  }
  function row(k, v, link) {
    var tr = document.createElement("tr"), a = document.createElement("td"), b = document.createElement("td");
    a.textContent = k;
    if (link) { var an = document.createElement("a"); an.href = link; an.rel = "noopener noreferrer"; an.target = "_blank"; an.textContent = v; an.className = "mono"; b.appendChild(an); }
    else { b.textContent = v; if (/^0x|^[1-9A-HJ-NP-Za-km-z]{32,}/.test(v)) b.className = "mono"; }
    tr.appendChild(a); tr.appendChild(b); $("sw-rows").appendChild(tr);
  }
  var account = null, last = null;
  function isEvmAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || ""); }
  function isSolAddr(a) { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || ""); }

  async function quote() {
    reset();
    try {
      var fcn = $("sw-fc").value, tcn = $("sw-tc").value, fts = $("sw-ft").value, tts = $("sw-tt").value;
      var fc = CHAINS[fcn], tc = CHAINS[tcn];
      if (fcn === tcn && fts === tts) throw new Error("Choose different tokens for a same-chain swap.");
      if (fc.family !== tc.family) throw new Error("Cross-family routes (EVM and Solana) are available in SwapRoute MCP.");
      var amountRaw = toBase($("sw-amt").value, fc.tokens[fts][1]);
      var fee = FEE[fc.family];
      var typed = $("sw-addr").value.trim();
      var from = fee;
      if (typed) {
        if (fc.family === "evm" ? !isEvmAddr(typed) : !isSolAddr(typed)) throw new Error("The wallet address does not look valid for " + fcn + ".");
        from = typed;
      } else if (account && fc.family === "evm") from = account;
      var qs = new URLSearchParams({ fromChain: fc.key, toChain: tc.key, fromToken: fc.tokens[fts][0], toToken: tc.tokens[tts][0], fromAmount: amountRaw, fromAddress: from });
      qs.set("distributionFees[0][receiver]", fee);
      qs.set("distributionFees[0][percentage]", FEE_PCT);
      $("sw-quote").disabled = true; status(m.loading);
      var j = null, step = null;
      var r = await fetch("https://li.quest/v1/quote?" + qs.toString(), { headers: { accept: "application/json" }, referrerPolicy: "no-referrer" });
      if (r.ok) { j = await r.json(); }
      else if (r.status !== 429) { var ej = await r.json().catch(function () { return {}; }); throw new Error("LI.FI quote failed (HTTP " + r.status + ")" + (ej && ej.message ? ": " + String(ej.message).slice(0, 200) : "")); }
      else {
        var body = { fromChainId: fc.key === "SOL" ? "SOL" : Number(fc.key), toChainId: tc.key === "SOL" ? "SOL" : Number(tc.key), fromTokenAddress: fc.tokens[fts][0], toTokenAddress: tc.tokens[tts][0], fromAmount: amountRaw, fromAddress: from, options: { order: "RECOMMENDED", distributionFees: [{ receiver: fee, percentage: 0.0025 }] } };
        var r2 = await fetch("https://li.quest/v1/advanced/routes", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), referrerPolicy: "no-referrer" });
        var j2 = await r2.json().catch(function () { return {}; });
        if (!r2.ok || !j2.routes || !j2.routes.length) throw new Error("LI.FI is rate limiting quotes right now (HTTP " + r2.status + "). Please retry in a few minutes.");
        var best = j2.routes.filter(function (x) { return (x.tags || []).indexOf("RECOMMENDED") >= 0; })[0] || j2.routes[0];
        step = best.steps[0];
        j = { estimate: step.estimate, tool: step.tool, includedSteps: step.includedSteps || [], transactionRequest: null, fromRoutes: true };
        if (fc.family === "evm" && from !== fee) {
          var r3 = await fetch("https://li.quest/v1/advanced/stepTransaction", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(step), referrerPolicy: "no-referrer" }).catch(function () { return null; });
          if (r3 && r3.ok) { var j3 = await r3.json().catch(function () { return {}; }); if (j3.transactionRequest) { j.transactionRequest = j3.transactionRequest; if (j3.estimate && j3.estimate.approvalAddress) j.estimate.approvalAddress = j3.estimate.approvalAddress; } }
        }
      }
      var est = j.estimate || {};
      var dist = (est.feeCosts || []).filter(function (f) { return f.name === "Distributions"; })[0];
      var recips = dist && dist.feeSplit && dist.feeSplit.recipients || [];
      var verified = recips.some(function (x) { return String(x.walletAddress).toLowerCase() === fee.toLowerCase(); });
      var tx = j.transactionRequest || null;
      $("sw-rows").textContent = "";
      row("Route", fcn + " " + fts + " → " + tcn + " " + tts + (fcn !== tcn ? " (cross-chain)" : ""));
      row("You send", $("sw-amt").value.trim() + " " + fts);
      row("Expected to receive", fromBase(est.toAmount, tc.tokens[tts][1]) + " " + tts);
      row("Minimum received (after slippage)", fromBase(est.toAmountMin, tc.tokens[tts][1]) + " " + tts);
      row("Distribution fee (0.25%)", dist ? fromBase(dist.amount, fc.tokens[fts][1]) + " " + ((dist.token && dist.token.symbol) || fts) + " → " + fee : "not present");
      row("Fee recipient verified in quote", verified ? "yes" : "no");
      (est.feeCosts || []).filter(function (f) { return f.name !== "Distributions"; }).forEach(function (f) {
        row("LI.FI / route cost: " + f.name, fromBase(f.amount, f.token && f.token.decimals !== undefined ? f.token.decimals : fc.tokens[fts][1]) + " " + ((f.token && f.token.symbol) || ""));
      });
      if (est.gasCosts && est.gasCosts.length) row("Estimated source gas", est.gasCosts.map(function (g) { return "$" + g.amountUSD; }).join(" + "));
      var cross = (j.includedSteps || []).filter(function (s) { return s.type === "cross"; })[0];
      row(fcn !== tcn ? "Bridge / tool" : "Tool", (cross && cross.tool) || j.tool || "-");
      if (est.executionDuration) row("Estimated duration", est.executionDuration + " s");
      if (tx && tx.to) row("Transaction target", tx.to);
      if (j.estimate && j.estimate.approvalAddress && fc.tokens[fts][0] !== E) row("Approval spender", j.estimate.approvalAddress);
      $("sw-out").hidden = false;
      if (!verified) { status(m.feeMissing, true); return; }
      if (fc.family !== "evm") { status(m.sol); return; }
      if (!tx) { status(from === fee ? m.connectFirst : m.txLater); return; }
      if (String(tx.to || "").toLowerCase() !== LIFI_EVM_DIAMOND) { status(m.badTarget, true); return; }
      last = { j: j, tx: tx, fc: fc, fcn: fcn, fromTok: fc.tokens[fts][0], amountRaw: amountRaw, from: from, approval: est.approvalAddress };
      if (!tx) { status(from === fee ? m.connectFirst : m.txLater); return; }
      status(m.ready);
      $("sw-send").disabled = false;
    } catch (e) { status(String(e && e.message || e), true); }
    finally { $("sw-quote").disabled = false; }
  }

  function provider() { return window.ethereum && typeof window.ethereum.request === "function" ? window.ethereum : null; }
  async function connect() {
    var p = provider();
    if (!p) { status(m.noWallet, true); return null; }
    try {
      var accs = await p.request({ method: "eth_requestAccounts" });
      account = accs && accs[0] ? String(accs[0]) : null;
      if (account) { $("sw-addr").value = account; status(m.connected + account); }
      return account;
    } catch (e) { status(m.rejected, true); return null; }
  }
  async function ensureChain(p, chainId) {
    var hex = "0x" + Number(chainId).toString(16);
    var cur = await p.request({ method: "eth_chainId" });
    if (String(cur).toLowerCase() === hex) return;
    status(m.wrongChain);
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  }
  function pad32(h) { return h.replace(/^0x/, "").toLowerCase().padStart(64, "0"); }
  async function allowance(p, token, owner, spender) {
    var data = "0xdd62ed3e" + pad32(owner) + pad32(spender);
    var res = await p.request({ method: "eth_call", params: [{ to: token, data: data }, "latest"] });
    try { return BigInt(res); } catch (e) { return 0n; }
  }
  async function send() {
    if (!last) { status(m.needQuote, true); return; }
    var p = provider();
    if (!p) { status(m.noWallet, true); return; }
    $("sw-send").disabled = true;
    try {
      if (!account) await connect();
      if (!account) return;
      if (last.from.toLowerCase() !== account.toLowerCase()) { status(m.quotedFor, true); $("sw-send").disabled = true; return; }
      await ensureChain(p, last.fc.key);
      if (last.fromTok !== E && isEvmAddr(last.approval)) {
        var al = await allowance(p, last.fromTok, account, last.approval);
        if (al < BigInt(last.amountRaw)) {
          status(m.approving);
          var approveData = "0x095ea7b3" + pad32(last.approval) + BigInt(last.amountRaw).toString(16).padStart(64, "0");
          var ah = await p.request({ method: "eth_sendTransaction", params: [{ from: account, to: last.fromTok, data: approveData, value: "0x0" }] });
          for (var i = 0; i < 60; i++) {
            await new Promise(function (res) { setTimeout(res, 3000); });
            var rc = await p.request({ method: "eth_getTransactionReceipt", params: [ah] }).catch(function () { return null; });
            if (rc) break;
          }
        }
      }
      status(m.sending);
      var tx = last.tx;
      var params = { from: account, to: tx.to, data: tx.data };
      if (tx.value !== undefined && tx.value !== null) params.value = typeof tx.value === "string" && tx.value.startsWith("0x") ? tx.value : "0x" + BigInt(tx.value).toString(16);
      if (tx.gasLimit) params.gas = typeof tx.gasLimit === "string" && tx.gasLimit.startsWith("0x") ? tx.gasLimit : "0x" + BigInt(tx.gasLimit).toString(16);
      var hash = await p.request({ method: "eth_sendTransaction", params: [params] });
      var ex = { "1": "https://etherscan.io/tx/", "8453": "https://basescan.org/tx/", "42161": "https://arbiscan.io/tx/", "10": "https://optimistic.etherscan.io/tx/", "137": "https://polygonscan.com/tx/", "56": "https://bscscan.com/tx/", "43114": "https://snowtrace.io/tx/" }[last.fc.key];
      var el = $("sw-status"); el.className = "status"; el.textContent = m.sent;
      if (ex && /^0x[0-9a-fA-F]{64}$/.test(hash)) { var a = document.createElement("a"); a.href = ex + hash; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = hash; el.appendChild(a); } else el.appendChild(document.createTextNode(String(hash)));
      last = null;
    } catch (e) {
      status(e && e.code === 4001 ? m.rejected : String(e && e.message || e).slice(0, 240), true);
      $("sw-send").disabled = !last;
    }
  }
  $("sw-quote").addEventListener("click", quote);
  $("sw-connect").addEventListener("click", async function () { var prev = account; await connect(); if (account !== prev) { last = null; $("sw-send").disabled = true; } });
  $("sw-send").addEventListener("click", send);
})();
