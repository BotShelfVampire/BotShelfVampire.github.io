// SwapRoute homepage swap panel. Non-custodial: asks the public LI.FI API for a route and
// hands the unsigned transaction to the user's own injected EVM wallet, which signs and sends it.
// Flow: one click on "Swap" fetches the quote and opens one confirmation screen; only the
// "Confirm swap" button on that screen asks the wallet to sign.
// Fee recipients are fixed here and are never read from the URL, cookies or storage.
(function () {
  "use strict";
  var E = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
  var FEE = Object.freeze({ evm: "0xa22BbF67c85264e2606E133315858f9567DEfF8D", solana: "27f9r4obVczWnFMiUxq34jMN5eve5CuNTWYhY7EyCQsR" });
  var LIFI_EVM_DIAMOND = "0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae";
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
    en: { loading: "Getting the best route…", noWallet: "No EVM wallet found in this browser. Install a wallet extension to swap.", rejected: "The request was declined in the wallet.", feeMissing: "The quote did not include the expected 0.25% fee, so the swap was stopped.", badTarget: "Unexpected transaction target, so the swap was stopped.", sol: "Solana swaps are quoted here. To sign one, use SwapRoute MCP with your Solana wallet.", txLater: "LI.FI did not return a signable transaction right now. Please try again in a few minutes.", connectConfirm: "Connect wallet", confirm: "Confirm swap", approving: "Approve the token in your wallet…", sending: "Confirm the swap in your wallet…", switching: "Switch your wallet to the source chain…", sent: "Transaction sent: ", review: "Review the details, then confirm." },
    ja: { loading: "最適なルートを取得しています…", noWallet: "このブラウザに EVM ウォレットが見つかりません。スワップするにはウォレット拡張機能をインストールしてください。", rejected: "ウォレットでリクエストが拒否されました。", feeMissing: "見積もりに所定の 0.25% 手数料が含まれていないため、スワップを停止しました。", badTarget: "想定外の送信先コントラクトのため、スワップを停止しました。", sol: "Solana のスワップはここで見積もりを表示します。署名は SwapRoute MCP と Solana ウォレットをご利用ください。", txLater: "現在 LI.FI から署名用トランザクションが返っていません。数分後に再度お試しください。", connectConfirm: "ウォレットを接続", confirm: "スワップを確定", approving: "ウォレットでトークンを承認してください…", sending: "ウォレットでスワップを承認してください…", switching: "ウォレットを送信元チェーンに切り替えてください…", sent: "トランザクションを送信しました: ", review: "内容を確認してから確定してください。" },
    zh: { loading: "正在获取最佳路由…", noWallet: "此浏览器中未找到 EVM 钱包。请安装钱包扩展后再兑换。", rejected: "请求在钱包中被拒绝。", feeMissing: "报价中未包含预期的 0.25% 手续费，已停止兑换。", badTarget: "交易目标合约异常，已停止兑换。", sol: "此处提供 Solana 兑换报价。如需签名，请使用 SwapRoute MCP 配合您的 Solana 钱包。", txLater: "LI.FI 目前未返回可签名的交易，请几分钟后重试。", connectConfirm: "连接钱包", confirm: "确认兑换", approving: "请在钱包中授权该代币…", sending: "请在钱包中确认兑换…", switching: "请将钱包切换到源链…", sent: "交易已发送：", review: "请核对详情后确认。" },
    ko: { loading: "최적 경로를 찾는 중…", noWallet: "이 브라우저에서 EVM 지갑을 찾을 수 없습니다. 스왑하려면 지갑 확장 프로그램을 설치하세요.", rejected: "지갑에서 요청이 거부되었습니다.", feeMissing: "견적에 예상된 0.25% 수수료가 없어 스왑을 중단했습니다.", badTarget: "예상치 못한 트랜잭션 대상이어서 스왑을 중단했습니다.", sol: "Solana 스왑은 여기에서 견적을 제공합니다. 서명하려면 SwapRoute MCP와 Solana 지갑을 사용하세요.", txLater: "현재 LI.FI가 서명 가능한 트랜잭션을 반환하지 않았습니다. 몇 분 후 다시 시도하세요.", connectConfirm: "지갑 연결", confirm: "스왑 확정", approving: "지갑에서 토큰을 승인하세요…", sending: "지갑에서 스왑을 확인하세요…", switching: "지갑을 출발 체인으로 전환하세요…", sent: "트랜잭션 전송됨: ", review: "내용을 확인한 뒤 확정하세요." },
    es: { loading: "Buscando la mejor ruta…", noWallet: "No se encontró ninguna wallet EVM en este navegador. Instala una extensión de wallet para hacer el swap.", rejected: "La solicitud fue rechazada en la wallet.", feeMissing: "La cotización no incluyó la comisión esperada del 0,25 %, así que se detuvo el swap.", badTarget: "Destino de transacción inesperado, así que se detuvo el swap.", sol: "Aquí se cotizan los swaps de Solana. Para firmar uno, usa SwapRoute MCP con tu wallet de Solana.", txLater: "LI.FI no devolvió una transacción firmable ahora. Inténtalo de nuevo en unos minutos.", connectConfirm: "Conectar wallet", confirm: "Confirmar swap", approving: "Aprueba el token en tu wallet…", sending: "Confirma el swap en tu wallet…", switching: "Cambia tu wallet a la cadena de origen…", sent: "Transacción enviada: ", review: "Revisa los detalles y confirma." }
  };
  var m = MSG[lang] || MSG.en;
  function status(msg, err) { var el = $("sw-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  function cstatus(msg, err) { var el = $("cf-status"); el.textContent = msg || ""; el.className = err ? "status err" : "status"; }
  function fillChains(sel) { Object.keys(CHAINS).forEach(function (c) { var o = document.createElement("option"); o.value = c; o.textContent = c.charAt(0).toUpperCase() + c.slice(1); sel.appendChild(o); }); }
  function fillTokens(chainSel, tokSel, prefer) {
    var toks = Object.keys(CHAINS[chainSel.value].tokens), keep = prefer || tokSel.value;
    tokSel.textContent = "";
    toks.forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = t; tokSel.appendChild(o); });
    if (toks.indexOf(keep) >= 0) tokSel.value = keep;
  }
  fillChains($("sw-fc")); fillChains($("sw-tc"));
  $("sw-fc").value = "base"; $("sw-tc").value = "arbitrum";
  fillTokens($("sw-fc"), $("sw-ft"), "USDC"); fillTokens($("sw-tc"), $("sw-tt"), "WETH");

  var account = null, last = null, busy = false;
  function reset() { last = null; $("sw-preview").textContent = "-"; status(""); closeModal(); }
  $("sw-fc").onchange = function () { fillTokens($("sw-fc"), $("sw-ft")); reset(); };
  $("sw-tc").onchange = function () { fillTokens($("sw-tc"), $("sw-tt")); reset(); };
  ["sw-ft", "sw-tt"].forEach(function (id) { $(id).addEventListener("change", reset); });
  $("sw-amt").addEventListener("input", reset);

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
    return (v / b).toString() + (f ? "." + f.slice(0, 6) : "");
  }

  // ---- Drain guard: refuse any LI.FI transaction that would move more than the entered amount,
  // approve anyone other than the LI.FI diamond, or pay the output to anyone other than the user's wallet.
  var LIFI_SEL = Object.freeze({"0xc5d60e97": "other", "0x72dd147e": "other", "0x36b92404": "other", "0x7260352d": "other", "0xa1f1ce43": "bridge", "0x1794958f": "swapbridge", "0x6a90d66e": "bridge", "0x9b054bc4": "swapbridge", "0x6a51e9a9": "bridge", "0x63267469": "swapbridge", "0x8dc9932d": "bridge", "0x83f31917": "swapbridge", "0x90f21c80": "other", "0xecda1c0e": "other", "0x3abdecb4": "other", "0x698fbb56": "other", "0xc9851d0b": "bridge", "0x3cc9517b": "swapbridge", "0xbe3d05be": "other", "0xe0a4201c": "bridge", "0x4f3b0759": "swapbridge", "0x0315138f": "bridge", "0x8fd4d4dd": "swapbridge", "0x0ad553b3": "bridge", "0xee3314a1": "swapbridge", "0x02d452ab": "bridge", "0xe9017dc5": "swapbridge", "0x4004633e": "bridge", "0x2c7d2db0": "swapbridge", "0x5fcb0260": "bridge", "0xbe3d5ec5": "swapbridge", "0x05c54990": "bridge", "0x8352664c": "swapbridge", "0x678786ea": "bridge", "0x07b8e4c7": "swapbridge", "0x5f9af35d": "bridge", "0x76ad76fe": "swapbridge", "0xfc5f1003": "bridge", "0x606326ff": "swapbridge", "0x4666fc80": "swap", "0x733214a3": "swap", "0xaf7060fd": "swap", "0x2c57e884": "swap", "0x5fd9ae2e": "swap", "0x736eac0b": "swap", "0x6f9206ba": "bridge", "0x9c4b6dd9": "swapbridge", "0xf66fe519": "bridge", "0x7bf96e0a": "swapbridge", "0x02cba4a3": "bridge", "0xa9d0550f": "swapbridge", "0x8bf6ef99": "bridge", "0x9feb6731": "swapbridge", "0x9b6ee8e4": "bridge", "0x55206216": "swapbridge", "0xee9e98e0": "bridge", "0x4c279d6b": "swapbridge", "0x7dbcf1d9": "bridge", "0x6d21c5df": "swapbridge", "0x65782c4b": "bridge", "0xb9eaf86d": "swapbridge", "0x51ba4f75": "bridge", "0x2201536d": "swapbridge", "0xb4875292": "bridge", "0x80c65808": "swapbridge", "0x4213dfff": "bridge", "0x22256e89": "swapbridge", "0xef55f6dd": "bridge", "0xa342d3ff": "swapbridge", "0x4698f032": "bridge", "0x02631b09": "swapbridge", "0xc9fb76b1": "bridge", "0x9c70d7e6": "swapbridge", "0x782621d8": "bridge", "0x95726782": "swapbridge", "0xce8a97a5": "bridge", "0x5bb5d448": "swapbridge", "0xbab2bcfd": "bridge", "0x4f5e54b8": "swapbridge", "0xaf62c7d6": "bridge", "0xb4f37581": "swapbridge", "0xf434d6ca": "bridge", "0x17917a4e": "swapbridge", "0x092e8fa4": "bridge", "0xa3443faa": "swapbridge", "0x3f313808": "bridge", "0xa8f66666": "swapbridge", "0x14d53077": "bridge", "0xa6010a66": "swapbridge", "0x0691ff78": "bridge", "0xf26e657f": "swapbridge", "0xe23b7a08": "bridge", "0xc46059b2": "swapbridge", "0x9700ad75": "bridge", "0x7d9dd78b": "swapbridge", "0x2541ec57": "bridge", "0xad673d88": "swapbridge", "0x64261d58": "bridge", "0x21a3af52": "swapbridge", "0x65c958d4": "bridge", "0xac3dcc95": "swapbridge"});
  var ZERO_ADDR = "0000000000000000000000000000000000000000";
  var POLYMER_SEL = Object.freeze({ "0xf434d6ca": 1, "0x17917a4e": 1 });
  function wordAt(hex, index) {
    var start = index * 64;
    if (start < 0 || start + 64 > hex.length) throw new Error("short calldata");
    return hex.slice(start, start + 64);
  }
  function addrOf(word) { return word.slice(24); }
  function normAddr(a) {
    var s = String(a || "").toLowerCase().replace(/^0x/, "");
    if (s === E.slice(2).toLowerCase()) return ZERO_ADDR;
    return s;
  }
  function decodeSwapArray(hex, arrayIndex, multiple) {
    var out = [];
    if (multiple) {
      var n = Number(BigInt("0x" + wordAt(hex, arrayIndex)));
      if (!(n >= 0 && n <= 20)) throw new Error("bad swap count");
      var head = arrayIndex + 1;
      for (var i = 0; i < n; i++) {
        var rel = Number(BigInt("0x" + wordAt(hex, head + i)) / 32n);
        out.push(decodeSwap(hex, head + rel));
      }
    } else {
      out.push(decodeSwap(hex, arrayIndex));
    }
    return out;
  }
  function decodeSwap(hex, i) {
    return {
      callTo: addrOf(wordAt(hex, i)),
      approveTo: addrOf(wordAt(hex, i + 1)),
      sending: addrOf(wordAt(hex, i + 2)),
      receiving: addrOf(wordAt(hex, i + 3)),
      fromAmount: BigInt("0x" + wordAt(hex, i + 4)),
      requiresDeposit: BigInt("0x" + wordAt(hex, i + 6)) !== 0n
    };
  }
  function inspectLifiCalldata(data, expect) {
    var raw = String(data || "").toLowerCase();
    if (!/^0x[0-9a-f]+$/.test(raw) || raw.length < 10) return { ok: false, why: "calldata" };
    var sel = raw.slice(0, 10);
    var hex = raw.slice(10);
    if (hex.length % 64 !== 0) return { ok: false, why: "calldata" };
    var kind = LIFI_SEL[sel];
    var user = normAddr(expect.user);
    var recipient = expect.recipient ? normAddr(expect.recipient) : user;
    var fromTok = normAddr(expect.fromToken);
    var amount = BigInt(expect.amountRaw);
    var value = BigInt(expect.value || 0);
    var nativeFrom = fromTok === ZERO_ADDR;
    if (nativeFrom) { if (value !== amount) return { ok: false, why: "value" }; }
    else if (value !== 0n) return { ok: false, why: "value" };
    if (!kind) return { ok: false, why: "selector" };
    try {
      if (kind === "swap") {
        var receiver = addrOf(wordAt(hex, 3));
        if (receiver !== recipient) return { ok: false, why: "receiver" };
        var minOut = BigInt("0x" + wordAt(hex, 4));
        if (minOut <= 0n) return { ok: false, why: "min" };
        var multiple = sel === "0x2c57e884" || sel === "0x5fd9ae2e" || sel === "0x736eac0b";
        var swapOff = Number(BigInt("0x" + wordAt(hex, 5)) / 32n);
        var swaps = decodeSwapArray(hex, swapOff, multiple);
        var pulled = 0n;
        for (var i = 0; i < swaps.length; i++) {
          if (!swaps[i].requiresDeposit) continue;
          if (swaps[i].sending !== fromTok && !(nativeFrom && swaps[i].sending === ZERO_ADDR)) return { ok: false, why: "asset" };
          pulled += swaps[i].fromAmount;
        }
        if (!nativeFrom && pulled !== amount) return { ok: false, why: "amount" };
        if (nativeFrom && pulled > amount) return { ok: false, why: "amount" };
        return { ok: true };
      }
      if (sel === "0x092e8fa4" || sel === "0xa3443faa") return { ok: false, why: "receiver" };
      if (kind === "bridge" || kind === "swapbridge") {
        var b = Number(BigInt("0x" + wordAt(hex, 0)) / 32n);
        var sending = addrOf(wordAt(hex, b + 4));
        var receiverB = addrOf(wordAt(hex, b + 5));
        var minAmount = BigInt("0x" + wordAt(hex, b + 6));
        var dest = BigInt("0x" + wordAt(hex, b + 7));
        var hasDestCall = BigInt("0x" + wordAt(hex, b + 9)) !== 0n;
        if (hasDestCall) return { ok: false, why: "destination-call" };
        if (String(dest) !== String(expect.toChain)) return { ok: false, why: "destination" };
        if (expect.toFamily === "evm") {
          if (receiverB !== recipient) return { ok: false, why: "receiver" };
        } else if (POLYMER_SEL[sel]) {
          // Polymer CCTP: the real destination is polymerData.mintRecipient (bytes32), word 2 of the 3rd argument.
          if (!/^[0-9a-f]{64}$/.test(String(expect.destBytes || ""))) return { ok: false, why: "receiver" };
          var pw = Number(BigInt("0x" + wordAt(hex, 2)) / 32n);
          if (wordAt(hex, pw + 2) !== expect.destBytes) return { ok: false, why: "receiver" };
        } else {
          // Other bridges to non-EVM chains do not expose a recipient this guard can pin.
          return { ok: false, why: "receiver" };
        }
        if (kind === "bridge") {
          if (sending !== fromTok) return { ok: false, why: "asset" };
          if (minAmount !== amount) return { ok: false, why: "amount" };
        } else {
          var arrOff = Number(BigInt("0x" + wordAt(hex, 1)) / 32n);
          var sw = decodeSwapArray(hex, arrOff, true);
          var dep = 0n;
          for (var k = 0; k < sw.length; k++) {
            if (!sw[k].requiresDeposit) continue;
            if (sw[k].sending !== fromTok) return { ok: false, why: "asset" };
            dep += sw[k].fromAmount;
          }
          if (dep !== amount) return { ok: false, why: "amount" };
          if (minAmount > amount) return { ok: false, why: "amount" };
        }
        return { ok: true };
      }
      // Packed Across / Amarok entry points.
      var bytes = raw.slice(2);
      function sliceBytes(from, to) { return bytes.slice(from * 2, to * 2); }
      if (sel === "0xc5d60e97") {
        var depN = sliceBytes(12, 44).slice(24);
        var recN = sliceBytes(44, 76);
        if (depN !== user) return { ok: false, why: "depositor" };
        if (expect.toFamily !== "evm") return { ok: false, why: "receiver" };
        if (recN.slice(24) !== recipient) return { ok: false, why: "receiver" };
        return { ok: true };
      }
      if (sel === "0x36b92404") {
        var depE = sliceBytes(12, 44).slice(24);
        var recE = sliceBytes(44, 76);
        var sendE = sliceBytes(76, 108).slice(24);
        var amtE = BigInt("0x" + sliceBytes(140, 156));
        if (depE !== user) return { ok: false, why: "depositor" };
        if (expect.toFamily !== "evm") return { ok: false, why: "receiver" };
        if (recE.slice(24) !== recipient) return { ok: false, why: "receiver" };
        if (sendE !== fromTok || amtE !== amount) return { ok: false, why: "amount" };
        return { ok: true };
      }
      if (sel === "0x72dd147e") {
        var p = Number(BigInt("0x" + wordAt(hex, 0)) / 32n);
        var recM = wordAt(hex, p + 1);
        var depM = addrOf(wordAt(hex, p + 2));
        if (depM !== user) return { ok: false, why: "depositor" };
        if (expect.toFamily !== "evm") return { ok: false, why: "receiver" };
        if (addrOf(recM) !== recipient) return { ok: false, why: "receiver" };
        return { ok: true };
      }
      if (sel === "0x7260352d") {
        var p2 = Number(BigInt("0x" + wordAt(hex, 0)) / 32n);
        var rec2 = wordAt(hex, p2 + 1);
        var dep2 = addrOf(wordAt(hex, p2 + 2));
        var send2 = addrOf(wordAt(hex, 1));
        var amt2 = BigInt("0x" + wordAt(hex, 2));
        if (dep2 !== user) return { ok: false, why: "depositor" };
        if (expect.toFamily !== "evm") return { ok: false, why: "receiver" };
        if (addrOf(rec2) !== recipient) return { ok: false, why: "receiver" };
        if (send2 !== fromTok || amt2 !== amount) return { ok: false, why: "amount" };
        return { ok: true };
      }
      if (sel === "0x90f21c80" || sel === "0xecda1c0e") {
        var recA = sliceBytes(12, 32);
        var sendA = sliceBytes(32, 52);
        var amtA = BigInt("0x" + sliceBytes(52, 68));
        if (expect.toFamily !== "evm") return { ok: false, why: "receiver" };
        if (recA !== recipient || sendA !== fromTok || amtA !== amount) return { ok: false, why: "amount" };
        return { ok: true };
      }
      if (sel === "0x3abdecb4" || sel === "0x698fbb56") {
        if (expect.toFamily !== "evm") return { ok: false, why: "receiver" };
        if (addrOf(wordAt(hex, 1)) !== recipient) return { ok: false, why: "receiver" };
        if (addrOf(wordAt(hex, 2)) !== fromTok || BigInt("0x" + wordAt(hex, 3)) !== amount) return { ok: false, why: "amount" };
        return { ok: true };
      }
      if (sel === "0xbe3d05be") {
        var off = Number(BigInt("0x" + wordAt(hex, 0)));
        var len = Number(BigInt("0x" + wordAt(hex, off / 32)));
        var inner = "0x" + hex.slice((off + 32) * 2, (off + 32 + len) * 2);
        return inspectLifiCalldata(inner, expect);
      }
    } catch (e) { return { ok: false, why: "decode" }; }
    return { ok: false, why: "selector" };
  }

  function provider() { return window.ethereum && typeof window.ethereum.request === "function" ? window.ethereum : null; }
  function short(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
  function showWallet() { $("sw-wallet").textContent = account ? short(account) : ""; }
  async function knownAccount() {
    var p = provider(); if (!p) return null;
    try { var a = await p.request({ method: "eth_accounts" }); return a && a[0] ? String(a[0]) : null; } catch (e) { return null; }
  }

  async function fetchRoute(fc, tc, fts, tts, amountRaw, from, fee, order) {
    var qs = new URLSearchParams({ fromChain: fc.key, toChain: tc.key, fromToken: fc.tokens[fts][0], toToken: tc.tokens[tts][0], fromAmount: amountRaw, fromAddress: from });
    if (order) qs.set("order", order);
    qs.set("distributionFees[0][receiver]", fee);
    qs.set("distributionFees[0][percentage]", "0.0025");
    var r = await fetch("https://li.quest/v1/quote?" + qs.toString(), { headers: { accept: "application/json" }, referrerPolicy: "no-referrer" });
    if (r.ok) return await r.json();
    if (r.status !== 429) { var ej = await r.json().catch(function () { return {}; }); throw new Error("LI.FI quote failed (HTTP " + r.status + ")" + (ej && ej.message ? ": " + String(ej.message).slice(0, 200) : "")); }
    var body = { fromChainId: fc.key === "SOL" ? "SOL" : Number(fc.key), toChainId: tc.key === "SOL" ? "SOL" : Number(tc.key), fromTokenAddress: fc.tokens[fts][0], toTokenAddress: tc.tokens[tts][0], fromAmount: amountRaw, fromAddress: from, options: { order: "RECOMMENDED", distributionFees: [{ receiver: fee, percentage: 0.0025 }] } };
    var r2 = await fetch("https://li.quest/v1/advanced/routes", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), referrerPolicy: "no-referrer" });
    var j2 = await r2.json().catch(function () { return {}; });
    if (!r2.ok || !j2.routes || !j2.routes.length) throw new Error("LI.FI is rate limiting quotes right now (HTTP " + r2.status + "). Please retry in a few minutes.");
    var best = j2.routes.filter(function (x) { return (x.tags || []).indexOf("RECOMMENDED") >= 0; })[0] || j2.routes[0];
    var step = best.steps[0];
    var j = { estimate: step.estimate, tool: step.tool, includedSteps: step.includedSteps || [], transactionRequest: null };
    if (fc.family === "evm" && from !== fee) {
      var r3 = await fetch("https://li.quest/v1/advanced/stepTransaction", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(step), referrerPolicy: "no-referrer" }).catch(function () { return null; });
      if (r3 && r3.ok) { var j3 = await r3.json().catch(function () { return {}; }); if (j3.transactionRequest) { j.transactionRequest = j3.transactionRequest; if (j3.estimate && j3.estimate.approvalAddress) j.estimate.approvalAddress = j3.estimate.approvalAddress; } }
    }
    return j;
  }


  // Fee check: the SwapRoute fee must be exactly 0.25% (percentage 0.0025) and paid only to the fixed fee recipient.
  var FEE_PCT = "0.0025";
  function feeOk(dist, fee) {
    if (!dist) return false;
    var split = dist.feeSplit || {};
    var recips = split.recipients || [];
    if (!recips.length) return false;
    var toFee = 0n, total = 0n;
    try {
      for (var i = 0; i < recips.length; i++) {
        var amt = BigInt(recips[i].fee || "0");
        total += amt;
        if (String(recips[i].walletAddress).toLowerCase() === fee.toLowerCase()) toFee += amt;
        else if (amt !== 0n) return false; // a share to any other wallet
      }
      if (toFee <= 0n || toFee !== BigInt(dist.amount || "0")) return false;
    } catch (e) { return false; }
    if (dist.percentage === undefined || dist.percentage === null) return false;
    var pct;
    try { pct = Number(dist.percentage); } catch (e) { return false; }
    return pct === Number(FEE_PCT);
  }
  var LBL = {
    en: { sr: "SwapRoute fee (0.25%)", lifi: "LI.FI fee", other: "Other route fees", custody: "SwapRoute itself never takes custody of your funds. Transactions are signed in your own wallet, and swapped funds arrive in your own wallet. SwapRoute's fee is 0.25%. LI.FI, the routing provider, also charges its own fee (shown separately above), and network gas is separate. Crypto transactions cannot be reversed." },
    ja: { sr: "SwapRoute 手数料（0.25%）", lifi: "LI.FI 手数料", other: "その他のルート手数料", custody: "SwapRoute がお客様の資金を預かることはありません。署名はご自身のウォレットで行い、スワップした資金はご自身のウォレットに届きます。SwapRoute の手数料は 0.25% です。これとは別に、ルート提供元の LI.FI の手数料（上に別表示）と、ネットワーク手数料（ガス代）がかかります。暗号資産の取引は取り消せません。" },
    zh: { sr: "SwapRoute 手续费（0.25%）", lifi: "LI.FI 手续费", other: "其他路由费用", custody: "SwapRoute 不会托管您的资金。交易由您自己的钱包签名，兑换所得会到达您自己的钱包。SwapRoute 的手续费为 0.25%。此外，路由提供方 LI.FI 还会收取其自身的手续费（上方单独显示），网络 Gas 费另计。加密货币交易无法撤销。" },
    ko: { sr: "SwapRoute 수수료 (0.25%)", lifi: "LI.FI 수수료", other: "기타 경로 수수료", custody: "SwapRoute는 고객의 자금을 보관하지 않습니다. 거래는 본인 지갑에서 서명하며, 스왑된 자금은 본인 지갑으로 들어옵니다. SwapRoute 수수료는 0.25%입니다. 이와 별도로 경로 제공자인 LI.FI의 수수료(위에 따로 표시)와 네트워크 가스비가 부과됩니다. 암호화폐 거래는 취소할 수 없습니다." },
    es: { sr: "Comisión de SwapRoute (0,25 %)", lifi: "Comisión de LI.FI", other: "Otras comisiones de ruta", custody: "SwapRoute nunca custodia tus fondos. Las transacciones se firman en tu propia wallet y los fondos intercambiados llegan a tu propia wallet. La comisión de SwapRoute es del 0,25 %. Además, LI.FI, el proveedor de rutas, cobra su propia comisión (mostrada por separado arriba), y el gas de red va aparte. Las transacciones de cripto no se pueden revertir." }
  };
  var lb = LBL[lang] || LBL.en;
  lb.sr = lb.sr.trim();
  function feeText(f, fc, fts) {
    if (!f) return "-";
    var tok = (f.token && f.token.symbol) || fts;
    var pct = f.percentage !== undefined && f.percentage !== null && isFinite(Number(f.percentage)) ? " (" + (Number(f.percentage) * 100).toFixed(2) + "%)" : "";
    return fromBase(f.amount, (f.token && f.token.decimals !== undefined) ? f.token.decimals : fc.tokens[fts][1]) + " " + tok + pct;
  }
  function extraRow(anchorId, id, label) {
    var el = $(id); if (el) return el;
    var anchor = $(anchorId); if (!anchor) return null;
    var row = anchor.closest ? anchor.closest(".crow") : anchor.parentNode;
    if (!row || !row.parentNode) return null;
    var r = document.createElement("div"); r.className = "crow";
    var a = document.createElement("span"); a.textContent = label;
    el = document.createElement("span"); el.id = id;
    r.appendChild(a); r.appendChild(el);
    row.parentNode.insertBefore(r, row.nextSibling);
    return el;
  }
  function showFees(est, dist, fc, fts, feeId, anchorAfterId) {
    var feeEl = $(feeId);
    if (feeEl && feeEl.previousElementSibling) feeEl.previousElementSibling.textContent = lb.sr;
    if (feeEl) feeEl.textContent = dist ? feeText(dist, fc, fts) : "-";
    var costs = est.feeCosts || [];
    var lifi = costs.filter(function (f) { return f.name === "LIFI Fixed Fee"; });
    var others = costs.filter(function (f) { return f.name !== "LIFI Fixed Fee" && f.name !== "Distributions" && f.included !== false && f.amount && BigInt(f.amount) > 0n; });
    var lifiEl = extraRow(anchorAfterId, feeId + "-lifi", lb.lifi);
    if (lifiEl) lifiEl.textContent = lifi.length ? lifi.map(function (f) { return feeText(f, fc, fts); }).join(" + ") : "-";
    var oEl = extraRow(feeId + "-lifi", feeId + "-other", lb.other);
    if (oEl) {
      oEl.textContent = others.map(function (f) { return f.name + ": " + feeText(f, fc, fts); }).join("; ");
      var orow = oEl.parentNode; if (orow) orow.hidden = !others.length;
    }
  }
  function fixCustody() {
    if (!LBL[lang]) return; // keep the page's own language on pages in other languages
    ["cf-custody"].forEach(function (id) { var el = $(id); if (el) el.textContent = lb.custody; });
    document.querySelectorAll("p.custody").forEach(function (el) { el.textContent = lb.custody; });
  }
  fixCustody();

  function openModal() { $("sw-modal").hidden = false; $("cf-confirm").focus(); }
  function closeModal() { $("sw-modal").hidden = true; cstatus(""); }

  // Step 1: one click -> quote -> one confirmation screen.
  async function startSwap() {
    if (busy) return;
    busy = true; $("sw-quote").disabled = true;
    last = null; $("sw-out").hidden = true;
    try {
      var fcn = $("sw-fc").value, tcn = $("sw-tc").value, fts = $("sw-ft").value, tts = $("sw-tt").value;
      var fc = CHAINS[fcn], tc = CHAINS[tcn];
      if (fcn === tcn && fts === tts) throw new Error("Choose different tokens for a same-chain swap.");
      if (fc.family !== tc.family) throw new Error("Routes between EVM and Solana are available in SwapRoute MCP.");
      var amountRaw = toBase($("sw-amt").value, fc.tokens[fts][1]);
      var fee = FEE[fc.family];
      if (!account && fc.family === "evm") { account = await knownAccount(); }
      if (!account && fc.family === "evm" && provider()) {
        // Connecting shares only the public address; it does not sign anything.
        try { var accs = await provider().request({ method: "eth_requestAccounts" }); account = accs && accs[0] ? String(accs[0]) : null; }
        catch (e) { throw new Error(m.rejected); }
      }
      showWallet();
      var from = (account && fc.family === "evm") ? account : fee;
      status(m.loading);
      var j = await fetchRoute(fc, tc, fts, tts, amountRaw, from, fee);
      // Prefer the route with the higher output (lower cost and price impact), which matters most for large sizes.
      var routeNote = "";
      try {
        var alt = await fetchRoute(fc, tc, fts, tts, amountRaw, from, fee, "CHEAPEST");
        if (alt && alt.estimate && alt.estimate.toAmount && j.estimate && j.estimate.toAmount && BigInt(alt.estimate.toAmount) > BigInt(j.estimate.toAmount)) {
          if (alt.transactionRequest || !j.transactionRequest) { j = alt; }
        }
      } catch (e) {}
      var est = j.estimate || {};
      var dist = (est.feeCosts || []).filter(function (f) { return f.name === "Distributions"; })[0];
      var verified = feeOk(dist, fee);
      var tx = j.transactionRequest || null;
      var cross = (j.includedSteps || []).filter(function (s) { return s.type === "cross"; })[0];
      var recv = fromBase(est.toAmount, tc.tokens[tts][1]) + " " + tts;
      $("sw-preview").textContent = recv;
      $("cf-pay").textContent = $("sw-amt").value.trim() + " " + fts + " · " + fcn;
      $("cf-recv").textContent = recv + " · " + tcn;
      $("cf-route").textContent = fcn + " → " + tcn + " · " + ((cross && cross.tool) || j.tool || "-");
      $("cf-min").textContent = fromBase(est.toAmountMin, tc.tokens[tts][1]) + " " + tts;
      showFees(est, dist, fc, fts, "cf-fee", "cf-fee");
      $("cf-feeto").textContent = fee;
      var rt = $("cf-recvto"); rt.textContent = (account && fc.family === "evm") ? account : rt.getAttribute("data-none");
      $("cf-gas").textContent = est.gasCosts && est.gasCosts.length ? est.gasCosts.map(function (g) { return "$" + g.amountUSD; }).join(" + ") : "-";
      var fi = Number(est.fromAmountUSD), ti = Number(est.toAmountUSD);
      $("cf-impact").textContent = (fi > 0 && ti > 0) ? ((ti - fi) / fi * 100).toFixed(2) + "%" : "-";
      var slip = j.action && j.action.slippage;
      $("cf-slip").textContent = slip !== undefined && slip !== null ? (Number(slip) * 100).toFixed(2) + "%" : "0.50%";
      var btn = $("cf-confirm");
      btn.textContent = m.confirm; btn.disabled = false; btn.dataset.mode = "confirm";
      status("");
      if (!verified) { cstatus(m.feeMissing, true); btn.disabled = true; openModal(); return; }
      if (fc.family !== "evm") { cstatus(m.sol); btn.disabled = true; openModal(); return; }
      last = { tx: tx, fc: fc, fromTok: fc.tokens[fts][0], amountRaw: amountRaw, from: from, approval: est.approvalAddress, sel: [fcn, tcn, fts, tts, amountRaw] };
      if (!account) { btn.disabled = true; cstatus(m.noWallet, true); openModal(); return; }
      if (!tx) { cstatus(m.txLater); btn.disabled = true; openModal(); return; }
      if (String(tx.to || "").toLowerCase() !== LIFI_EVM_DIAMOND) { cstatus(m.badTarget, true); btn.disabled = true; last = null; openModal(); return; }
      if (fc.family === "evm" && est.approvalAddress && String(est.approvalAddress).toLowerCase() !== LIFI_EVM_DIAMOND) { cstatus(m.badTarget, true); btn.disabled = true; last = null; openModal(); return; }
      if (tx.chainId !== undefined && tx.chainId !== null && Number(tx.chainId) !== Number(fc.key)) { cstatus(m.badTarget, true); btn.disabled = true; last = null; openModal(); return; }
      if (tx.from && String(tx.from).toLowerCase() !== String(from).toLowerCase()) { cstatus(m.badTarget, true); btn.disabled = true; last = null; openModal(); return; }
      var guard = inspectLifiCalldata(tx.data, { user: from, fromToken: fc.tokens[fts][0], amountRaw: amountRaw, value: tx.value || "0x0", toChain: tc.key, toFamily: tc.family, destBytes: "" });
      if (!guard.ok) { cstatus(m.badTarget, true); btn.disabled = true; last = null; openModal(); return; }
      cstatus(m.review);
      openModal();
    } catch (e) { status(String(e && e.message || e), true); }
    finally { busy = false; $("sw-quote").disabled = false; }
  }

  async function ensureChain(p, chainId) {
    var hex = "0x" + Number(chainId).toString(16);
    var cur = await p.request({ method: "eth_chainId" });
    if (String(cur).toLowerCase() === hex) return;
    cstatus(m.switching);
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  }
  function pad32(h) { return h.replace(/^0x/, "").toLowerCase().padStart(64, "0"); }
  function isEvmAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || ""); }
  async function allowance(p, token, owner, spender) {
    var res = await p.request({ method: "eth_call", params: [{ to: token, data: "0xdd62ed3e" + pad32(owner) + pad32(spender) }, "latest"] });
    try { return BigInt(res); } catch (e) { return 0n; }
  }
  function hexQty(v) { return typeof v === "string" && v.startsWith("0x") ? v : "0x" + BigInt(v).toString(16); }

  // Step 2: the single confirmation. Only here is the wallet asked to sign.
  async function confirmSwap() {
    var btn = $("cf-confirm");
    var p = provider();
    if (btn.dataset.mode === "connect") {
      if (!p) { cstatus(m.noWallet, true); return; }
      try {
        var accs = await p.request({ method: "eth_requestAccounts" });
        account = accs && accs[0] ? String(accs[0]) : null;
      } catch (e) { cstatus(m.rejected, true); return; }
      showWallet();
      if (!account || !last) return;
      // Rebuild the route for the connected address, then show the same confirmation again.
      var sel = last.sel;
      closeModal();
      $("sw-fc").value = sel[0]; $("sw-tc").value = sel[1];
      fillTokens($("sw-fc"), $("sw-ft"), sel[2]); fillTokens($("sw-tc"), $("sw-tt"), sel[3]);
      await startSwap();
      return;
    }
    if (!last || !last.tx) { cstatus(m.txLater, true); return; }
    if (!p) { cstatus(m.noWallet, true); return; }
    if (!account || last.from.toLowerCase() !== account.toLowerCase()) { cstatus(m.txLater, true); return; }
    btn.disabled = true;
    try {
      await ensureChain(p, last.fc.key);
      if (last.fromTok !== E && isEvmAddr(last.approval)) {
        if (String(last.approval).toLowerCase() !== LIFI_EVM_DIAMOND) throw new Error(m.badTarget);
        var al = await allowance(p, last.fromTok, account, last.approval);
        if (al !== BigInt(last.amountRaw)) {
          cstatus(m.approving);
          var ah = await p.request({ method: "eth_sendTransaction", params: [{ from: account, to: last.fromTok, data: "0x095ea7b3" + pad32(last.approval) + BigInt(last.amountRaw).toString(16).padStart(64, "0"), value: "0x0" }] });
          for (var i = 0; i < 60; i++) {
            await new Promise(function (res) { setTimeout(res, 3000); });
            var rc = await p.request({ method: "eth_getTransactionReceipt", params: [ah] }).catch(function () { return null; });
            if (rc) break;
          }
        }
      }
      cstatus(m.sending);
      var tx = last.tx;
      if (String(tx.to || "").toLowerCase() !== LIFI_EVM_DIAMOND) throw new Error(m.badTarget);
      if (tx.chainId !== undefined && tx.chainId !== null && Number(tx.chainId) !== Number(last.fc.key)) throw new Error(m.badTarget);
      if (tx.from && String(tx.from).toLowerCase() !== String(account).toLowerCase()) throw new Error(m.badTarget);
      var nowChain = await p.request({ method: "eth_chainId" });
      if (parseInt(nowChain, 16) !== Number(last.fc.key)) throw new Error(m.badTarget);
      var again = inspectLifiCalldata(tx.data, { user: account, fromToken: last.fromTok, amountRaw: last.amountRaw, value: tx.value || "0x0", toChain: last.sel[1] && CHAINS[last.sel[1]].key, toFamily: CHAINS[last.sel[1]].family, destBytes: "" });
      if (!again.ok) throw new Error(m.badTarget);
      var params = { from: account, to: tx.to, data: tx.data };
      if (tx.value !== undefined && tx.value !== null) params.value = hexQty(tx.value);
      if (tx.gasLimit) params.gas = hexQty(tx.gasLimit);
      var hash = await p.request({ method: "eth_sendTransaction", params: [params] });
      closeModal();
      var ex = { "1": "https://etherscan.io/tx/", "8453": "https://basescan.org/tx/", "42161": "https://arbiscan.io/tx/", "10": "https://optimistic.etherscan.io/tx/", "137": "https://polygonscan.com/tx/", "56": "https://bscscan.com/tx/", "43114": "https://snowtrace.io/tx/" }[last.fc.key];
      var el = $("sw-status"); el.className = "status"; el.textContent = m.sent;
      if (ex && /^0x[0-9a-fA-F]{64}$/.test(hash)) { var a = document.createElement("a"); a.href = ex + hash; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = hash; el.appendChild(a); } else el.appendChild(document.createTextNode(String(hash)));
      last = null;
    } catch (e) {
      cstatus(e && e.code === 4001 ? m.rejected : String(e && e.message || e).slice(0, 240), true);
      btn.disabled = false;
    }
  }

  $("sw-quote").addEventListener("click", startSwap);
  $("cf-confirm").addEventListener("click", confirmSwap);
  $("cf-back").addEventListener("click", function () { closeModal(); last = null; });
  $("sw-modal").addEventListener("click", function (e) { if (e.target === $("sw-modal")) { closeModal(); last = null; } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("sw-modal").hidden) { closeModal(); last = null; } });
  if (provider() && provider().on) {
    try { provider().on("accountsChanged", function (a) { account = a && a[0] ? String(a[0]) : null; showWallet(); reset(); }); } catch (e) {}
  }
  knownAccount().then(function (a) { account = a; showWallet(); });

  // Landing pages: show a read-only live quote (no wallet connection, no signature).
  async function autoloadQuote() {
    if (document.body.getAttribute("data-autoload-quote") !== "1" || !$("lq-send")) return;
    try {
      var fcn = $("sw-fc").value, tcn = $("sw-tc").value, fts = $("sw-ft").value, tts = $("sw-tt").value;
      var fc = CHAINS[fcn], tc = CHAINS[tcn];
      var amountRaw = toBase($("sw-amt").value, fc.tokens[fts][1]);
      var fee = FEE[fc.family];
      var from = (account && fc.family === "evm") ? account : fee;
      var j = await fetchRoute(fc, tc, fts, tts, amountRaw, from, fee);
      try {
        var alt = await fetchRoute(fc, tc, fts, tts, amountRaw, from, fee, "CHEAPEST");
        if (alt && alt.estimate && alt.estimate.toAmount && j.estimate && j.estimate.toAmount && BigInt(alt.estimate.toAmount) > BigInt(j.estimate.toAmount)) j = alt;
      } catch (e) {}
      var est = j.estimate || {};
      var dist = (est.feeCosts || []).filter(function (f) { return f.name === "Distributions"; })[0];
      var cross = (j.includedSteps || []).filter(function (s) { return s.type === "cross"; })[0];
      $("lq-send").textContent = $("sw-amt").value.trim() + " " + fts + " (" + fcn + ")";
      $("lq-recv").textContent = fromBase(est.toAmount, tc.tokens[tts][1]) + " " + tts + " (" + tcn + ")";
      $("lq-min").textContent = fromBase(est.toAmountMin, tc.tokens[tts][1]) + " " + tts;
      var fi = Number(est.fromAmountUSD), ti = Number(est.toAmountUSD);
      $("lq-impact").textContent = (fi > 0 && ti > 0) ? ((ti - fi) / fi * 100).toFixed(2) + "%" : "-";
      showFees(est, dist, fc, fts, "lq-fee", "lq-fee");
      $("lq-route").textContent = ((cross && cross.tool) || j.tool || "-");
      $("sw-preview").textContent = fromBase(est.toAmount, tc.tokens[tts][1]) + " " + tts;
      $("lq-status").textContent = "";
    } catch (e) { $("lq-status").textContent = String(e && e.message || e); $("lq-status").className = "status err"; }
  }
  ["sw-fc", "sw-tc", "sw-ft", "sw-tt", "sw-amt"].forEach(function (id) { $(id).addEventListener("change", function () { autoloadQuote(); }); });
  autoloadQuote();
})();
