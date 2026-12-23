/*! SwapRoute embeddable swap entry v1.0.0 | MIT | https://botshelfvampire.github.io/ | Non-custodial: your wallet signs. Fee 0.25%. */
// SwapRoute embeddable swap entry: shared core (browser + Node >= 20).
// Non-custodial: this code never reads private keys and never signs. It returns quotes and UNSIGNED
// transactions that the user's own wallet signs.
// Fee recipients and the 0.25% fee are fixed here. They are never read from URL parameters, element
// attributes, cookies, storage or the host page, and caller-supplied fee options are ignored.
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SwapRouteCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = "1.0.0";
  var PRODUCT_URL = "https://botshelfvampire.github.io/";
  var LIFI = "https://li.quest/v1";
  var E = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
  var FEE_BPS = 25;
  var FEE_PERCENTAGE = "0.0025";
  var FEE_RECIPIENTS = Object.freeze({
    evm: "0xa22BbF67c85264e2606E133315858f9567DEfF8D",
    solana: "27f9r4obVczWnFMiUxq34jMN5eve5CuNTWYhY7EyCQsR",
    ton: "UQBimKw2uQPOZYXFYHNL6pcT3NwtUiBKrsQCPayIhPoArNlV",
    sui: "0x711ec17bc04d82d6b9da72922647c71772973de42a84c9c89ebf6f08fa582557"
  });
  // Only this LI.FI contract may be the target of an EVM transaction handed to the wallet.
  var LIFI_EVM_DIAMOND = "0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae";
  var TIMEOUT_MS = 40000;

  var CHAINS = Object.freeze({
    ethereum: { key: "1", chainId: 1, family: "evm", label: "Ethereum", tokens: { ETH: [E, 18], WETH: ["0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", 18], USDC: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6], USDT: ["0xdAC17F958D2ee523a2206206994597C13D831ec7", 6], DAI: ["0x6B175474E89094C44Da98b954EedeAC495271d0F", 18], WBTC: ["0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", 8] } },
    base: { key: "8453", chainId: 8453, family: "evm", label: "Base", tokens: { ETH: [E, 18], WETH: ["0x4200000000000000000000000000000000000006", 18], USDC: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6] } },
    arbitrum: { key: "42161", chainId: 42161, family: "evm", label: "Arbitrum", tokens: { ETH: [E, 18], WETH: ["0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", 18], USDC: ["0xaf88d065e77c8cC2239327C5EDb3A432268e5831", 6], USDT: ["0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", 6] } },
    optimism: { key: "10", chainId: 10, family: "evm", label: "Optimism", tokens: { ETH: [E, 18], WETH: ["0x4200000000000000000000000000000000000006", 18], USDC: ["0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", 6], USDT: ["0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", 6] } },
    polygon: { key: "137", chainId: 137, family: "evm", label: "Polygon", tokens: { POL: [E, 18], USDC: ["0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", 6], USDT: ["0xc2132D05D31c914a87C6611C10748AEb04B58e8F", 6], WETH: ["0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", 18] } },
    bnb: { key: "56", chainId: 56, family: "evm", label: "BNB Chain", tokens: { BNB: [E, 18], USDC: ["0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", 18], USDT: ["0x55d398326f99059fF775485246999027B3197955", 18] } },
    avalanche: { key: "43114", chainId: 43114, family: "evm", label: "Avalanche", tokens: { AVAX: [E, 18], USDC: ["0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", 6], USDT: ["0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7", 6] } },
    // LI.FI accepts the symbol "SOL" for native SOL (verified live); the wrapped-SOL mint fails to build cross-chain routes.
    solana: { key: "SOL", chainId: null, family: "solana", label: "Solana", tokens: { SOL: ["SOL", 9], USDC: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6], USDT: ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", 6] } }
  });
  var ALIASES = { eth: "ethereum", mainnet: "ethereum", "1": "ethereum", bsc: "bnb", "56": "bnb", matic: "polygon", pol: "polygon", "137": "polygon", arb: "arbitrum", "42161": "arbitrum", op: "optimism", "10": "optimism", "8453": "base", avax: "avalanche", "43114": "avalanche", sol: "solana" };

  function SwapRouteError(code, message, extra) {
    var e = new Error(message);
    e.name = "SwapRouteError";
    e.code = code;
    if (extra) for (var k in extra) e[k] = extra[k];
    return e;
  }

  function normalizeChain(input) {
    if (input === undefined || input === null || input === "") throw SwapRouteError("UNSUPPORTED_CHAIN", "chain is required");
    var k = String(input).trim().toLowerCase();
    var name = CHAINS[k] ? k : ALIASES[k];
    if (!name) throw SwapRouteError("UNSUPPORTED_CHAIN", "Unsupported chain: " + String(input).slice(0, 40) + ". Supported: " + Object.keys(CHAINS).join(", "));
    return name;
  }

  function isEvmAddress(a) { return typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a); }
  function isSolAddress(a) { return typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a); }
  function validAddressFor(family, a) { return family === "evm" ? isEvmAddress(a) : isSolAddress(a); }

  function resolveToken(chainName, token) {
    var c = CHAINS[chainName];
    if (token === undefined || token === null || token === "") throw SwapRouteError("UNSUPPORTED_TOKEN", "token is required");
    var t = String(token).trim();
    var sym = t.toUpperCase();
    if (chainName === "polygon" && sym === "MATIC") sym = "POL";
    if (c.tokens[sym]) return { symbol: sym, address: c.tokens[sym][0], decimals: c.tokens[sym][1], native: c.tokens[sym][0] === E || c.tokens[sym][0] === "SOL" };
    if (c.family === "evm" && isEvmAddress(t)) {
      var known = Object.keys(c.tokens).filter(function (s) { return c.tokens[s][0].toLowerCase() === t.toLowerCase(); })[0];
      return { symbol: known || null, address: t, decimals: known ? c.tokens[known][1] : null, native: t.toLowerCase() === E.toLowerCase() };
    }
    if (c.family === "solana" && isSolAddress(t)) {
      if (t === "So11111111111111111111111111111111111111112" || t === "11111111111111111111111111111111") return { symbol: "SOL", address: "SOL", decimals: 9, native: true };
      var k2 = Object.keys(c.tokens).filter(function (s) { return c.tokens[s][0] === t; })[0];
      return { symbol: k2 || null, address: t, decimals: k2 ? c.tokens[k2][1] : null, native: false };
    }
    throw SwapRouteError("UNSUPPORTED_TOKEN", "Unknown token on " + chainName + ": " + t.slice(0, 60));
  }

  // Accepts "100", "0.5", ".5", "1,5" (single comma as decimal separator), "1,000,000" / "1 000 000" (thousands groups).
  function parseAmount(input, decimals) {
    var s = String(input === undefined || input === null ? "" : input).trim().replace(/[\s\u00a0\u202f]/g, "");
    if (!s) throw SwapRouteError("INVALID_AMOUNT", "Enter an amount.");
    if (/^\d{1,3}(,\d{3}){2,}(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
    else if (/^\d+,\d+$/.test(s) && !/^\d{1,3},\d{3}$/.test(s)) s = s.replace(",", ".");
    else if (/^\d{1,3},\d{3}$/.test(s)) throw SwapRouteError("INVALID_AMOUNT", "Ambiguous amount: use a dot for decimals and no thousands separators.");
    if (s.charAt(0) === ".") s = "0" + s;
    if (!/^\d+(\.\d+)?$/.test(s)) throw SwapRouteError("INVALID_AMOUNT", "Enter a positive decimal amount.");
    if (s.replace(".", "").length > 40) throw SwapRouteError("INVALID_AMOUNT", "Amount is too large.");
    var parts = s.split("."), f = parts[1] || "";
    if (decimals !== null && decimals !== undefined && f.replace(/0+$/, "").length > decimals) throw SwapRouteError("INVALID_AMOUNT", "Too many decimal places for this token (max " + decimals + ").");
    var d = decimals === null || decimals === undefined ? Math.max(f.length, 0) : decimals;
    var v = BigInt(parts[0]) * (10n ** BigInt(d)) + BigInt(((f + "0".repeat(d)).slice(0, d)) || "0");
    if (v <= 0n) throw SwapRouteError("INVALID_AMOUNT", "Amount must be greater than zero.");
    return { raw: v.toString(), normalized: parts[0].replace(/^0+(?=\d)/, "") + (f.replace(/0+$/, "") ? "." + f.replace(/0+$/, "") : "") };
  }

  function formatUnits(raw, decimals, maxFrac) {
    if (raw === undefined || raw === null || raw === "") return "-";
    var v = BigInt(raw), d = decimals === null || decimals === undefined ? 0 : decimals, b = 10n ** BigInt(d);
    var f = (v % b).toString().padStart(d, "0").replace(/0+$/, "");
    var lim = maxFrac === undefined ? 6 : maxFrac;
    if (f.length > lim) f = f.slice(0, lim);
    f = f.replace(/0+$/, "");
    return (v / b).toString() + (f ? "." + f : "");
  }

  function feeRecipientFor(chainName) { return FEE_RECIPIENTS[CHAINS[chainName].family]; }

  // Normalizes and validates a swap request. Fee-related inputs (feeRecipient, feeBps, fee, receiver...) are ignored.
  function normalizeRequest(p) {
    p = p || {};
    var fromChain = normalizeChain(p.fromChain !== undefined ? p.fromChain : p.from_chain);
    var toChain = normalizeChain(p.toChain !== undefined ? p.toChain : (p.to_chain !== undefined ? p.to_chain : fromChain));
    var from = resolveToken(fromChain, p.fromToken !== undefined ? p.fromToken : p.from_token);
    var to = resolveToken(toChain, p.toToken !== undefined ? p.toToken : p.to_token);
    if (fromChain === toChain && from.address.toLowerCase() === to.address.toLowerCase()) throw SwapRouteError("SAME_TOKEN", "Choose different tokens for a same-chain swap.");
    var amt = parseAmount(p.amount, from.decimals);
    var fc = CHAINS[fromChain], tc = CHAINS[toChain];
    var sender = p.sender ? String(p.sender).trim() : null;
    if (sender && !validAddressFor(fc.family, sender)) throw SwapRouteError("INVALID_ADDRESS", "sender is not a valid " + fc.family + " address");
    var recipient = p.recipient ? String(p.recipient).trim() : null;
    if (recipient && !validAddressFor(tc.family, recipient)) throw SwapRouteError("INVALID_ADDRESS", "recipient is not a valid " + tc.family + " address");
    var crossFamily = fc.family !== tc.family;
    if (crossFamily && !recipient) {
      if (tc.family === "solana") throw SwapRouteError("RECIPIENT_REQUIRED", "A Solana recipient address is required for routes to Solana.");
      throw SwapRouteError("RECIPIENT_REQUIRED", "An EVM recipient address is required for routes to EVM chains.");
    }
    var slippage = p.slippage === undefined || p.slippage === null || p.slippage === "" ? 0.005 : Number(p.slippage);
    if (!isFinite(slippage) || slippage < 0.0001 || slippage > 0.05) throw SwapRouteError("INVALID_SLIPPAGE", "slippage must be between 0.0001 and 0.05 (fraction)");
    return {
      fromChain: fromChain, toChain: toChain, from: from, to: to, amount: amt.normalized, amountRaw: amt.raw,
      sender: sender, recipient: recipient, slippage: slippage, crossChain: fromChain !== toChain, crossFamily: crossFamily,
      feeRecipient: feeRecipientFor(fromChain), feeBps: FEE_BPS
    };
  }

  function fetchImpl(opts) { return (opts && opts.fetch) || (typeof fetch === "function" ? fetch : null); }

  async function call(url, init, opts) {
    var f = fetchImpl(opts);
    if (!f) throw SwapRouteError("NO_FETCH", "fetch is not available");
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, (opts && opts.timeoutMs) || TIMEOUT_MS) : null;
    try {
      var res = await f(url, Object.assign({ referrerPolicy: "no-referrer" }, init || {}, ctrl ? { signal: ctrl.signal } : {}));
      var json = null;
      try { json = await res.json(); } catch (e) { json = null; }
      return { status: res.status, ok: res.ok, json: json || {} };
    } catch (e) {
      throw SwapRouteError("NETWORK", "Network error while contacting LI.FI: " + String(e && e.message || e));
    } finally { if (timer) clearTimeout(timer); }
  }

  function lifiMessage(j) { return j && j.message ? String(j.message).slice(0, 240) : ""; }

  function pickStep(routes) {
    var rec = routes.filter(function (r) { return (r.tags || []).indexOf("RECOMMENDED") >= 0; })[0];
    var best = routes.slice().sort(function (a, b) { return BigInt(b.toAmount || 0) > BigInt(a.toAmount || 0) ? 1 : -1; })[0];
    return { recommended: rec || routes[0], best: best, all: routes };
  }

  // Returns { step, source } where step has estimate, tool, includedSteps, transactionRequest (maybe null).
  async function fetchStep(req, needTx, opts) {
    var fromAddr = req.sender || req.feeRecipient;
    var toAddr = req.recipient || (req.crossFamily ? null : (req.sender || null));
    var qs = new URLSearchParams({
      fromChain: CHAINS[req.fromChain].key, toChain: CHAINS[req.toChain].key,
      fromToken: req.from.address, toToken: req.to.address, fromAmount: req.amountRaw, fromAddress: fromAddr,
      slippage: String(req.slippage)
    });
    if (toAddr && toAddr !== fromAddr) qs.set("toAddress", toAddr);
    qs.set("distributionFees[0][receiver]", req.feeRecipient);
    qs.set("distributionFees[0][percentage]", FEE_PERCENTAGE);
    var r = await call(LIFI + "/quote?" + qs.toString(), { headers: { accept: "application/json" } }, opts);
    if (r.ok && r.json && r.json.estimate) {
      var st = r.json;
      if (!needTx || (st.transactionRequest && st.transactionRequest.data)) return { step: st, source: "quote" };
    } else if (r.status !== 429 && r.ok === false && r.status < 500) {
      throw SwapRouteError("ROUTE_REFUSED", "LI.FI did not provide a route (HTTP " + r.status + ")" + (lifiMessage(r.json) ? ": " + lifiMessage(r.json) : ""), { httpStatus: r.status, lifiMessage: lifiMessage(r.json) });
    } else if (r.ok && !(r.json && r.json.estimate)) {
      throw SwapRouteError("ROUTE_REFUSED", "LI.FI returned no estimate" + (lifiMessage(r.json) ? ": " + lifiMessage(r.json) : ""), { httpStatus: r.status });
    }
    // Fallback: keyless /quote is rate limited (HTTP 429) or lacked a transaction; use POST /advanced/routes.
    var body = {
      fromChainId: CHAINS[req.fromChain].key === "SOL" ? "SOL" : Number(CHAINS[req.fromChain].key),
      toChainId: CHAINS[req.toChain].key === "SOL" ? "SOL" : Number(CHAINS[req.toChain].key),
      fromTokenAddress: req.from.address, toTokenAddress: req.to.address, fromAmount: req.amountRaw, fromAddress: fromAddr,
      options: { slippage: req.slippage, order: "RECOMMENDED", distributionFees: [{ receiver: req.feeRecipient, percentage: 0.0025 }] }
    };
    if (toAddr && toAddr !== fromAddr) body.toAddress = toAddr;
    var r2 = await call(LIFI + "/advanced/routes", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) }, opts);
    if (r2.status === 429) throw SwapRouteError("RATE_LIMITED", "LI.FI is rate limiting quotes right now (HTTP 429). Please retry in a few minutes.", { httpStatus: 429 });
    var routes = (r2.json && r2.json.routes) || [];
    if (!r2.ok || !routes.length) throw SwapRouteError("ROUTE_REFUSED", "LI.FI did not provide a route (HTTP " + r2.status + ")" + (lifiMessage(r2.json) ? ": " + lifiMessage(r2.json) : ""), { httpStatus: r2.status, lifiMessage: lifiMessage(r2.json) });
    var picked = pickStep(routes);
    var order = [picked.recommended].concat(picked.best !== picked.recommended ? [picked.best] : []).concat(routes.filter(function (x) { return x !== picked.recommended && x !== picked.best; }));
    function stepOf(route) {
      var s = Object.assign({}, route.steps[0]);
      if (!s.estimate || !s.estimate.toAmount) s.estimate = Object.assign({}, s.estimate || {}, { toAmount: route.toAmount, toAmountMin: route.toAmountMin, fromAmount: route.fromAmount });
      s.transactionRequest = s.transactionRequest && s.transactionRequest.data ? s.transactionRequest : null;
      return s;
    }
    if (!needTx) return { step: stepOf(order[0]), source: "advanced/routes" };
    var lastErr = null;
    for (var i = 0; i < Math.min(order.length, 4); i++) {
      var s0 = order[i].steps[0];
      var r3 = await call(LIFI + "/advanced/stepTransaction", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(s0) }, opts);
      if (r3.status === 429) { lastErr = SwapRouteError("RATE_LIMITED", "LI.FI is rate limiting quotes right now (HTTP 429). Please retry in a few minutes.", { httpStatus: 429 }); continue; }
      if (r3.ok && r3.json && r3.json.transactionRequest && r3.json.transactionRequest.data) {
        var merged = Object.assign(stepOf(order[i]), r3.json);
        return { step: merged, source: "advanced/routes+stepTransaction" };
      }
      lastErr = SwapRouteError("TX_UNAVAILABLE", "LI.FI did not return a signable transaction (HTTP " + r3.status + ")" + (lifiMessage(r3.json) ? ": " + lifiMessage(r3.json) : ""));
    }
    throw lastErr || SwapRouteError("TX_UNAVAILABLE", "LI.FI did not return a signable transaction.");
  }

  function feeCheck(step, req) {
    var est = step.estimate || {};
    var dist = (est.feeCosts || []).filter(function (f) { return f.name === "Distributions"; })[0];
    var recips = (dist && dist.feeSplit && dist.feeSplit.recipients) || [];
    var want = req.feeRecipient;
    var sol = CHAINS[req.fromChain].family === "solana";
    var match = recips.filter(function (x) { var w = String(x.walletAddress || ""); return sol ? w === want : w.toLowerCase() === want.toLowerCase(); })[0];
    var pct = dist ? Number(dist.percentage) : NaN;
    var amt = dist ? BigInt(dist.amount || "0") : 0n;
    var ok = !!dist && !!match && isFinite(pct) && Math.abs(pct - 0.0025) < 1e-9 && amt > 0n;
    return {
      ok: ok, bps: FEE_BPS, percent: "0.25%", recipient: want,
      amountRaw: dist ? String(dist.amount) : null,
      amount: dist ? formatUnits(dist.amount, (dist.token && dist.token.decimals !== undefined) ? dist.token.decimals : req.from.decimals) : null,
      token: (dist && dist.token && dist.token.symbol) || req.from.symbol,
      amountUSD: dist && dist.amountUSD !== undefined ? dist.amountUSD : null,
      percentageReported: dist ? dist.percentage : null
    };
  }

  function summarize(step, req, source) {
    var est = step.estimate || {};
    var cross = (step.includedSteps || []).filter(function (s) { return s.type === "cross"; })[0];
    var fee = feeCheck(step, req);
    var fi = Number(est.fromAmountUSD), ti = Number(est.toAmountUSD);
    var impact = fi > 0 && ti > 0 ? (ti - fi) / fi * 100 : null;
    var lifiFees = (est.feeCosts || []).filter(function (f) { return f.name !== "Distributions"; }).map(function (f) { return { name: f.name, amount: formatUnits(f.amount, f.token && f.token.decimals), token: f.token && f.token.symbol, percentage: f.percentage, included: f.included !== false }; });
    return {
      fromChain: req.fromChain, toChain: req.toChain,
      fromToken: req.from.symbol || req.from.address, toToken: req.to.symbol || req.to.address,
      amountIn: req.amount, amountInRaw: req.amountRaw,
      amountOutRaw: est.toAmount || null, amountOut: formatUnits(est.toAmount, req.to.decimals),
      amountOutMinRaw: est.toAmountMin || null, amountOutMin: formatUnits(est.toAmountMin, req.to.decimals),
      fromAmountUSD: est.fromAmountUSD || null, toAmountUSD: est.toAmountUSD || null,
      priceImpactPercent: impact === null ? null : Math.round(impact * 10000) / 10000,
      fee: fee,
      otherRouteFees: lifiFees,
      gasUSD: (est.gasCosts || []).reduce(function (s, g) { return s + Number(g.amountUSD || 0); }, 0) || null,
      route: (cross && cross.tool) || step.tool || null,
      executionDurationSec: est.executionDuration || null,
      approvalAddress: est.approvalAddress || null,
      crossChain: req.crossChain,
      toAddress: (step.action && step.action.toAddress) || null,
      source: source,
      feeVerified: fee.ok
    };
  }

  async function quote(params, opts) {
    var req = normalizeRequest(params);
    var got = await fetchStep(req, false, opts);
    var s = summarize(got.step, req, got.source);
    if (!s.feeVerified) throw SwapRouteError("FEE_MISSING", "The quote did not include the expected 0.25% fee to the SwapRoute fee recipient, so it was rejected.", { quote: s });
    s.request = req;
    s._step = got.step;
    return s;
  }

  function hexQty(v) { if (v === undefined || v === null || v === "") return "0x0"; return typeof v === "string" && v.indexOf("0x") === 0 ? v : "0x" + BigInt(v).toString(16); }

  // Builds an UNSIGNED transaction. Requires the sender address. Never signs.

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
  // Solana drain guard: simulate the unsigned transaction (read-only) and check the user's balance changes.
  // Input token outflow must not exceed the entered amount; SOL outflow must not exceed the entered amount
  // (native input) plus a small fee/rent allowance; no other token of the user may decrease; same-chain token
  // output must arrive in an account owned by the user. If the transaction cannot be simulated, it is refused.
  var SOL_RPC = "https://api.mainnet-beta.solana.com";
  var SOL_OVERHEAD = 30000000n;
  var WSOL_MINT = "So11111111111111111111111111111111111111112";
  var B58A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function b58encBytes(bytes) {
    var n = 0n;
    for (var i = 0; i < bytes.length; i++) n = (n << 8n) | BigInt(bytes[i]);
    var out = "";
    while (n > 0n) { out = B58A[Number(n % 58n)] + out; n = n / 58n; }
    for (var j = 0; j < bytes.length && bytes[j] === 0; j++) out = "1" + out;
    return out;
  }
  function b64bytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function compact(buf, i) {
    var v = 0, shift = 0;
    for (;;) { var b = buf[i++]; v |= (b & 0x7f) << shift; if (!(b & 0x80)) break; shift += 7; }
    return [v, i];
  }
  function parseSolMessage(buf) {
    var i = 0, r;
    r = compact(buf, i); i = r[1] + 64 * r[0];
    var version = "legacy";
    if (buf[i] & 0x80) { version = buf[i] & 0x7f; i += 1; }
    i += 3;
    r = compact(buf, i); i = r[1];
    var keys = [];
    for (var k = 0; k < r[0]; k++) { keys.push(b58encBytes(buf.slice(i, i + 32))); i += 32; }
    i += 32;
    r = compact(buf, i); i = r[1];
    for (var n = 0; n < r[0]; n++) {
      i += 1;
      var na = compact(buf, i); i = na[1] + na[0];
      var dl = compact(buf, i); i = dl[1] + dl[0];
    }
    var luts = [];
    if (version !== "legacy" && i < buf.length) {
      var nl = compact(buf, i); i = nl[1];
      for (var m = 0; m < nl[0]; m++) {
        var key = b58encBytes(buf.slice(i, i + 32)); i += 32;
        var nw = compact(buf, i); i = nw[1]; var w = Array.prototype.slice.call(buf.slice(i, i + nw[0])); i += nw[0];
        var nr = compact(buf, i); i = nr[1]; var ro = Array.prototype.slice.call(buf.slice(i, i + nr[0])); i += nr[0];
        luts.push({ key: key, indexes: w.concat(ro) });
      }
    }
    return { keys: keys, luts: luts };
  }
  async function solRpc(method, params) {
    var res = await fetch(SOL_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params }), referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error("rpc http " + res.status);
    var j = await res.json();
    if (j.error) throw new Error("rpc error");
    return j.result;
  }
  function tokInfo(acc) {
    var d = acc && acc.data;
    if (!d || typeof d !== "object" || !d.parsed || d.parsed.type !== "account") return null;
    var inf = d.parsed.info;
    return { owner: inf.owner, mint: inf.mint, amount: BigInt((inf.tokenAmount && inf.tokenAmount.amount) || "0"), delegate: inf.delegate || null };
  }
  function bytesContain(hay, needleHex) {
    if (!needleHex || needleHex.length !== 40) return false;
    var h = "";
    for (var i = 0; i < hay.length; i++) h += hay[i].toString(16).padStart(2, "0");
    return h.indexOf(needleHex) >= 0;
  }
  // expect: { user, fromMint, fromNative, amountRaw, sameChain, toMint, destEvm }
  async function inspectSolanaTransaction(serializedBase64, expect) {
    try {
      var rawTx = b64bytes(serializedBase64);
      var msg = parseSolMessage(rawTx);
      if (msg.keys[0] !== expect.user) return { ok: false, why: "fee-payer" };
      var all = msg.keys.slice();
      var lutBytes = [];
      for (var l = 0; l < msg.luts.length; l++) {
        var lut = msg.luts[l];
        var info = await solRpc("getAccountInfo", [lut.key, { encoding: "base64" }]);
        var data = info && info.value && info.value.data && info.value.data[0];
        if (!data) throw new Error("lookup table");
        var tb = b64bytes(data), addrs = [];
        for (var o = 56; o + 32 <= tb.length; o += 32) addrs.push(tb.slice(o, o + 32));
        for (var x = 0; x < lut.indexes.length; x++) {
          if (!addrs[lut.indexes[x]]) throw new Error("lookup index");
          lutBytes.push(addrs[lut.indexes[x]]);
          all.push(b58encBytes(addrs[lut.indexes[x]]));
        }
      }
      if (expect.destEvm) {
        var needle = String(expect.destEvm).toLowerCase().replace(/^0x/, "");
        var found = bytesContain(rawTx, needle) || lutBytes.some(function (b) { return bytesContain(b, needle); });
        if (!found) return { ok: false, why: "destination-recipient-not-encoded" };
      }
      var uniq = [];
      all.forEach(function (k) { if (uniq.indexOf(k) < 0) uniq.push(k); });
      var pre = [];
      for (var c = 0; c < uniq.length; c += 100) {
        var mr = await solRpc("getMultipleAccounts", [uniq.slice(c, c + 100), { encoding: "jsonParsed" }]);
        pre = pre.concat(mr.value);
      }
      var sim = await solRpc("simulateTransaction", [serializedBase64, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "processed", accounts: { encoding: "jsonParsed", addresses: uniq } }]);
      if (!sim || !sim.value || sim.value.err) return { ok: false, why: "simulation-failed" };
      var post = sim.value.accounts;
      if (!post || post.length !== uniq.length) return { ok: false, why: "simulation-accounts" };
      var amount = BigInt(expect.amountRaw), user = expect.user;
      var fromMint = expect.fromNative ? WSOL_MINT : expect.fromMint;
      var outMint = expect.toMint;
      var solPre = 0n, solPost = 0n, inPre = 0n, inPost = 0n, outGain = 0n;
      for (var q = 0; q < uniq.length; q++) {
        var a = pre[q], b = post[q];
        if (uniq[q] === user) { solPre = BigInt((a && a.lamports) || 0); solPost = BigInt((b && b.lamports) || 0); }
        var ta = tokInfo(a), tb2 = tokInfo(b);
        var op = ta && ta.owner, oq = tb2 && tb2.owner;
        if (op === user || oq === user) {
          var mint = (ta && ta.mint) || (tb2 && tb2.mint);
          var pa = op === user ? ta.amount : 0n, pb = oq === user ? tb2.amount : 0n;
          if (tb2 && tb2.delegate && tb2.delegate !== user && (!ta || ta.delegate !== tb2.delegate)) return { ok: false, why: "delegate-set" };
          if (op === user && oq && oq !== user) return { ok: false, why: "token-account-owner-changed" };
          if (ta && mint === WSOL_MINT) { solPre += BigInt((a && a.lamports) || 0); solPost += BigInt((b && b.lamports) || 0); }
          if (mint === fromMint && !expect.fromNative) { inPre += pa; inPost += pb; }
          else if (expect.sameChain && mint === outMint) { if (pb > pa) outGain += pb - pa; }
          else if (pb < pa) return { ok: false, why: "other-token-outflow" };
        }
      }
      var solDrop = solPre - solPost;
      if (expect.fromNative) {
        if (solDrop > amount + SOL_OVERHEAD) return { ok: false, why: "sol-outflow" };
      } else {
        if (solDrop > SOL_OVERHEAD) return { ok: false, why: "sol-outflow" };
        var drop = inPre - inPost;
        if (drop > amount) return { ok: false, why: "token-outflow" };
        if (drop <= 0n) return { ok: false, why: "input-not-spent" };
      }
      if (expect.sameChain && outMint !== WSOL_MINT && outGain <= 0n) return { ok: false, why: "output-not-received" };
      return { ok: true };
    } catch (e) {
      return { ok: false, why: "unverifiable" };
    }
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

  function solanaBytes(addr) {
    var A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    var n = 0n;
    var str = String(addr || "");
    for (var i = 0; i < str.length; i++) {
      var v = A.indexOf(str.charAt(i));
      if (v < 0) return "";
      n = n * 58n + BigInt(v);
    }
    var h = n.toString(16);
    if (h.length % 2) h = "0" + h;
    if (n === 0n) h = "";
    var zeros = 0;
    for (var z = 0; z < str.length && str.charAt(z) === "1"; z++) zeros++;
    h = "00".repeat(zeros) + h;
    if (h.length > 64) return "";
    return h.padStart(64, "0");
  }

  async function buildTransaction(params, opts) {
    var req = normalizeRequest(params);
    if (!req.sender) throw SwapRouteError("SENDER_REQUIRED", "sender (the user's wallet address) is required to build a transaction");
    var got = await fetchStep(req, true, opts);
    var s = summarize(got.step, req, got.source);
    if (!s.feeVerified) throw SwapRouteError("FEE_MISSING", "The quote did not include the expected 0.25% fee to the SwapRoute fee recipient, so it was rejected.", { quote: s });
    var tx = got.step.transactionRequest;
    if (!tx || !tx.data) throw SwapRouteError("TX_UNAVAILABLE", "LI.FI did not return a signable transaction right now.");
    var out = { quote: s, unsigned: true };
    if (CHAINS[req.fromChain].family === "solana") {
      var solDestFamily = CHAINS[req.toChain].family;
      if (solDestFamily !== "solana" && solDestFamily !== "evm") throw SwapRouteError("BAD_TARGET", "This Solana route cannot be verified; refusing to hand it to a wallet.");
      var solCheck = await inspectSolanaTransaction(tx.data, {
        user: req.sender,
        fromMint: req.from.address,
        fromNative: !!req.from.native || req.from.address === "11111111111111111111111111111111",
        amountRaw: req.amountRaw,
        sameChain: solDestFamily === "solana",
        toMint: req.to.native ? WSOL_MINT : req.to.address,
        destEvm: solDestFamily === "evm" ? req.recipient : null
      });
      if (!solCheck.ok) throw SwapRouteError("BAD_TARGET", "The Solana transaction could not be verified to spend only the entered amount (" + solCheck.why + "); refusing to hand it to a wallet.");
      out.type = "solana_versioned_transaction";
      out.transaction = { serializedBase64: tx.data, svmTransactionVersion: tx.svmTransactionVersion || null };
      out.note = "Quote-only in the embed widget. Deserialize and sign with the user's own Solana wallet; SwapRoute never signs.";
      return out;
    }
    if (String(tx.to || "").toLowerCase() !== LIFI_EVM_DIAMOND) throw SwapRouteError("BAD_TARGET", "Unexpected transaction target " + String(tx.to).slice(0, 60) + "; refusing to hand it to a wallet.");
    var destChain = CHAINS[req.toChain];
    var destFamily = destChain.family;
    var destUser = req.recipient || req.sender;
    var inspected = inspectLifiCalldata(tx.data, {
      user: req.sender,
      recipient: destFamily === "evm" ? (req.recipient || req.sender) : req.sender,
      fromToken: req.from.native ? E : req.from.address,
      amountRaw: req.amountRaw,
      value: tx.value || "0x0",
      toChain: destChain.key === "SOL" ? "1151111081099710" : destChain.key,
      toFamily: destFamily,
      destBytes: destFamily === "solana" ? solanaBytes(destUser) : ""
    });
    if (!inspected.ok) throw SwapRouteError("BAD_TARGET", "The unsigned transaction does not match the entered amount and the user's wallet (" + inspected.why + "); refusing to hand it to a wallet.");
    if (tx.chainId !== undefined && Number(tx.chainId) !== CHAINS[req.fromChain].chainId) throw SwapRouteError("BAD_TARGET", "Transaction chainId does not match the source chain.");
    if (tx.from && String(tx.from).toLowerCase() !== req.sender.toLowerCase()) throw SwapRouteError("BAD_TARGET", "Transaction sender does not match the requested sender.");
    if (!req.from.native && tx.data.toLowerCase().indexOf(req.feeRecipient.slice(2).toLowerCase()) < 0 && req.crossChain === false) {
      // Not fatal by itself (some encodings differ), but record it for callers.
      out.feeRecipientInCalldata = false;
    } else if (!req.from.native) out.feeRecipientInCalldata = tx.data.toLowerCase().indexOf(req.feeRecipient.slice(2).toLowerCase()) >= 0;
    var expectedTo = req.recipient || req.sender;
    if (s.toAddress && !req.crossFamily && String(s.toAddress).toLowerCase() !== expectedTo.toLowerCase()) throw SwapRouteError("BAD_RECIPIENT", "Route pays out to an unexpected address; refusing.");
    if (s.toAddress && req.crossFamily && String(s.toAddress) !== req.recipient) throw SwapRouteError("BAD_RECIPIENT", "Route pays out to an unexpected address; refusing.");
    out.type = "evm_transaction";
    out.transaction = { chainId: CHAINS[req.fromChain].chainId, from: req.sender, to: tx.to, data: tx.data, value: hexQty(tx.value) };
    if (tx.gasLimit) out.transaction.gasLimit = hexQty(tx.gasLimit);
    var spender = s.approvalAddress;
    out.approval = !req.from.native && spender ? { token: req.from.address, spender: spender, amountRaw: req.amountRaw } : null;
    if (out.approval && String(spender).toLowerCase() !== LIFI_EVM_DIAMOND) throw SwapRouteError("BAD_TARGET", "Unexpected approval spender; refusing.");
    return out;
  }

  async function status(params, opts) {
    params = params || {};
    var h = String(params.txHash || "").trim();
    if (!h || h.length > 120 || !/^[0-9a-zA-Z]+$/.test(h)) throw SwapRouteError("INVALID_TX", "txHash is required");
    var qs = new URLSearchParams({ txHash: h });
    if (params.fromChain) qs.set("fromChain", CHAINS[normalizeChain(params.fromChain)].key);
    if (params.toChain) qs.set("toChain", CHAINS[normalizeChain(params.toChain)].key);
    if (params.bridge) qs.set("bridge", String(params.bridge).slice(0, 40));
    var r = await call(LIFI + "/status?" + qs.toString(), { headers: { accept: "application/json" } }, opts);
    if (r.status === 404) return { txHash: h, status: "NOT_FOUND", done: false, readOnly: true, message: lifiMessage(r.json) };
    if (r.status === 429) throw SwapRouteError("RATE_LIMITED", "LI.FI is rate limiting right now (HTTP 429).", { httpStatus: 429 });
    if (!r.ok) throw SwapRouteError("STATUS_FAILED", "LI.FI status failed (HTTP " + r.status + ")" + (lifiMessage(r.json) ? ": " + lifiMessage(r.json) : ""));
    var j = r.json;
    return { txHash: h, status: j.status || null, substatus: j.substatus || null, substatusMessage: j.substatusMessage || null, tool: j.tool || null, sending: j.sending || null, receiving: j.receiving || null, done: j.status === "DONE", readOnly: true };
  }

  function chains() {
    return Object.keys(CHAINS).map(function (k) { return { name: k, label: CHAINS[k].label, family: CHAINS[k].family, chainId: CHAINS[k].chainId, tokens: Object.keys(CHAINS[k].tokens) }; });
  }

  return Object.freeze({
    VERSION: VERSION, PRODUCT_URL: PRODUCT_URL, FEE_BPS: FEE_BPS, FEE_PERCENT: "0.25%",
    FEE_RECIPIENTS: FEE_RECIPIENTS, LIFI_EVM_DIAMOND: LIFI_EVM_DIAMOND, CHAINS: CHAINS,
    SwapRouteError: SwapRouteError, normalizeChain: normalizeChain, resolveToken: resolveToken, parseAmount: parseAmount,
    formatUnits: formatUnits, normalizeRequest: normalizeRequest, feeCheck: feeCheck, feeRecipientFor: feeRecipientFor,
    quote: quote, buildTransaction: buildTransaction, status: status, chains: chains,
    isEvmAddress: isEvmAddress, isSolAddress: isSolAddress
  });
});

// SwapRoute embed locales. Localization only. Missing keys fall back to English.
(function (root, factory) {
  var api = factory();
  // When bundled after core (dist/swaproute-core.cjs), keep the core exports and attach locales to them.
  if (typeof module === "object" && module.exports && !(module.exports && module.exports.quote)) module.exports = api;
  root.SwapRouteLocales = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var L = {};
  L.en = {
    title: "Swap", from: "From", to: "To", chain: "Chain", token: "Token", amount: "Amount", recipient: "Recipient address on {chain}",
    getQuote: "Get quote", swap: "Swap", youPay: "You pay", youReceive: "You receive (estimated)", minReceived: "Minimum received",
    routeFee: "SwapRoute fee (0.25%)", otherFees: "Other route fees (LI.FI and bridges)", priceImpact: "Price impact and costs",
    networkFee: "Network fee (estimated)", route: "Route", receiveAt: "Received at", feeTo: "Fee recipient", confirmTitle: "Confirm swap",
    confirm: "Confirm swap", connect: "Connect wallet", back: "Back", review: "Check the details, then confirm in your wallet.",
    loading: "Getting a live quote…", noWallet: "No EVM wallet found in this browser. Install a wallet extension to swap. The quote above is still valid.",
    rejected: "The request was declined in the wallet.", feeMissing: "The quote did not include the expected 0.25% fee, so the swap was stopped.",
    badTarget: "Unexpected transaction target, so the swap was stopped.",
    solQuoteOnly: "Solana-source swaps are quote-only here. Sign with your own Solana wallet, for example through SwapRoute MCP.",
    txLater: "LI.FI did not return a signable transaction right now. Please try again in a few minutes.",
    approving: "Approve the token in your wallet…", sending: "Confirm the swap in your wallet…", switching: "Switch your wallet to the source chain…",
    sent: "Transaction sent:", track: "Check status", statusLabel: "Status:", rateLimited: "Quotes are rate limited right now. Please try again in a few minutes.",
    nonCustodial: "Non-custodial: you sign in your own wallet. SwapRoute never holds your funds or keys.", poweredBy: "SwapRoute",
    feeNote: "Fee: 0.25% of the amount you swap.", invalidAmount: "Enter a valid amount greater than zero.", recipientNeeded: "Enter the recipient address on the destination chain.",
    flip: "Switch direction", quoteOnly: "Quote only", language: "Language"
  };
  L.ar = {
    title: "مبادلة", from: "من", to: "إلى", chain: "الشبكة", token: "العملة", amount: "المبلغ", recipient: "عنوان المستلم على {chain}",
    getQuote: "احصل على السعر", swap: "مبادلة", youPay: "ستدفع", youReceive: "ستستلم (تقديري)", minReceived: "الحد الأدنى للاستلام",
    routeFee: "رسوم SwapRoute (0.25%)", otherFees: "رسوم المسار الأخرى (LI.FI والجسور)", priceImpact: "تأثير السعر والتكاليف",
    networkFee: "رسوم الشبكة (تقديرية)", route: "المسار", receiveAt: "الاستلام على", feeTo: "مستلم الرسوم", confirmTitle: "تأكيد المبادلة",
    confirm: "تأكيد المبادلة", connect: "ربط المحفظة", back: "رجوع", review: "راجع التفاصيل ثم أكّد في محفظتك.",
    loading: "جارٍ جلب سعر مباشر…", noWallet: "لم يتم العثور على محفظة EVM في هذا المتصفح. ثبّت إضافة محفظة للمبادلة. السعر أعلاه لا يزال صالحًا.",
    rejected: "تم رفض الطلب في المحفظة.", feeMissing: "لم يتضمن السعر رسوم 0.25% المتوقعة، لذلك تم إيقاف المبادلة.",
    badTarget: "وجهة المعاملة غير متوقعة، لذلك تم إيقاف المبادلة.",
    solQuoteOnly: "المبادلات التي تبدأ من Solana هي للتسعير فقط هنا. وقّع بمحفظة Solana الخاصة بك، مثلاً عبر SwapRoute MCP.",
    txLater: "لم تُرجع LI.FI معاملة قابلة للتوقيع الآن. حاول مرة أخرى بعد بضع دقائق.",
    approving: "وافق على العملة في محفظتك…", sending: "أكّد المبادلة في محفظتك…", switching: "بدّل محفظتك إلى شبكة المصدر…",
    sent: "تم إرسال المعاملة:", track: "تحقق من الحالة", statusLabel: "الحالة:", rateLimited: "الأسعار محدودة حالياً. حاول مرة أخرى بعد بضع دقائق.",
    nonCustodial: "غير احتجازي: توقّع في محفظتك الخاصة. لا تحتفظ SwapRoute بأموالك أو مفاتيحك أبداً.", poweredBy: "SwapRoute",
    feeNote: "الرسوم: 0.25% من المبلغ الذي تبادله.", invalidAmount: "أدخل مبلغاً صحيحاً أكبر من صفر.", recipientNeeded: "أدخل عنوان المستلم على شبكة الوجهة.",
    flip: "عكس الاتجاه", quoteOnly: "السعر فقط", language: "اللغة"
  };
  L.th = {
    title: "สวอป", from: "จาก", to: "ไปยัง", chain: "เชน", token: "โทเคน", amount: "จำนวน", recipient: "ที่อยู่ผู้รับบน {chain}",
    getQuote: "ดูราคา", swap: "สวอป", youPay: "คุณจ่าย", youReceive: "คุณจะได้รับ (โดยประมาณ)", minReceived: "ได้รับขั้นต่ำ",
    routeFee: "ค่าธรรมเนียม SwapRoute (0.25%)", otherFees: "ค่าธรรมเนียมเส้นทางอื่น (LI.FI และบริดจ์)", priceImpact: "ผลกระทบต่อราคาและต้นทุน",
    networkFee: "ค่าธรรมเนียมเครือข่าย (โดยประมาณ)", route: "เส้นทาง", receiveAt: "รับที่", feeTo: "ผู้รับค่าธรรมเนียม", confirmTitle: "ยืนยันการสวอป",
    confirm: "ยืนยันการสวอป", connect: "เชื่อมต่อกระเป๋าเงิน", back: "กลับ", review: "ตรวจสอบรายละเอียด แล้วยืนยันในกระเป๋าเงินของคุณ",
    loading: "กำลังดึงราคาแบบเรียลไทม์…", noWallet: "ไม่พบกระเป๋าเงิน EVM ในเบราว์เซอร์นี้ ติดตั้งส่วนขยายกระเป๋าเงินเพื่อสวอป ราคาด้านบนยังใช้ได้",
    rejected: "คำขอถูกปฏิเสธในกระเป๋าเงิน", feeMissing: "ราคาไม่มีค่าธรรมเนียม 0.25% ที่กำหนด จึงหยุดการสวอป",
    badTarget: "ปลายทางของธุรกรรมไม่ถูกต้อง จึงหยุดการสวอป",
    solQuoteOnly: "การสวอปที่เริ่มจาก Solana แสดงเฉพาะราคาที่นี่ ลงนามด้วยกระเป๋าเงิน Solana ของคุณเอง เช่น ผ่าน SwapRoute MCP",
    txLater: "ขณะนี้ LI.FI ไม่ได้ส่งธุรกรรมที่ลงนามได้ โปรดลองอีกครั้งในอีกไม่กี่นาที",
    approving: "อนุมัติโทเคนในกระเป๋าเงินของคุณ…", sending: "ยืนยันการสวอปในกระเป๋าเงินของคุณ…", switching: "สลับกระเป๋าเงินไปยังเชนต้นทาง…",
    sent: "ส่งธุรกรรมแล้ว:", track: "ตรวจสอบสถานะ", statusLabel: "สถานะ:", rateLimited: "ขณะนี้มีการจำกัดการขอราคา โปรดลองอีกครั้งในอีกไม่กี่นาที",
    nonCustodial: "ไม่รับฝากสินทรัพย์: คุณลงนามในกระเป๋าเงินของคุณเอง SwapRoute ไม่เคยถือเงินหรือกุญแจของคุณ", poweredBy: "SwapRoute",
    feeNote: "ค่าธรรมเนียม: 0.25% ของจำนวนที่คุณสวอป", invalidAmount: "กรอกจำนวนที่ถูกต้องและมากกว่าศูนย์", recipientNeeded: "กรอกที่อยู่ผู้รับบนเชนปลายทาง",
    flip: "สลับทิศทาง", quoteOnly: "ดูราคาเท่านั้น", language: "ภาษา"
  };
  L["zh-Hans"] = {
    title: "兑换", from: "从", to: "到", chain: "链", token: "代币", amount: "数量", recipient: "{chain} 上的接收地址",
    getQuote: "获取报价", swap: "兑换", youPay: "您支付", youReceive: "您将收到（预估）", minReceived: "最少收到",
    routeFee: "SwapRoute 手续费（0.25%）", otherFees: "其他路由费用（LI.FI 和跨链桥）", priceImpact: "价格影响和成本",
    networkFee: "网络费用（预估）", route: "路由", receiveAt: "接收地址", feeTo: "手续费接收方", confirmTitle: "确认兑换",
    confirm: "确认兑换", connect: "连接钱包", back: "返回", review: "请核对详情，然后在您的钱包中确认。",
    loading: "正在获取实时报价…", noWallet: "此浏览器中未找到 EVM 钱包。请安装钱包扩展后再兑换。上方报价仍然有效。",
    rejected: "请求在钱包中被拒绝。", feeMissing: "报价中未包含预期的 0.25% 手续费，已停止兑换。",
    badTarget: "交易目标合约异常，已停止兑换。",
    solQuoteOnly: "从 Solana 发起的兑换在此仅提供报价。请用您自己的 Solana 钱包签名，例如通过 SwapRoute MCP。",
    txLater: "LI.FI 目前未返回可签名的交易，请几分钟后重试。",
    approving: "请在钱包中授权该代币…", sending: "请在钱包中确认兑换…", switching: "请将钱包切换到源链…",
    sent: "交易已发送：", track: "查看状态", statusLabel: "状态：", rateLimited: "当前报价请求受限，请几分钟后重试。",
    nonCustodial: "非托管：您在自己的钱包中签名。SwapRoute 绝不保管您的资金或密钥。", poweredBy: "SwapRoute",
    feeNote: "手续费：兑换金额的 0.25%。", invalidAmount: "请输入大于零的有效数量。", recipientNeeded: "请输入目标链上的接收地址。",
    flip: "切换方向", quoteOnly: "仅报价", language: "语言"
  };
  L["zh-Hant"] = {
    title: "兌換", from: "從", to: "到", chain: "鏈", token: "代幣", amount: "數量", recipient: "{chain} 上的接收地址",
    getQuote: "取得報價", swap: "兌換", youPay: "您支付", youReceive: "您將收到（預估）", minReceived: "最少收到",
    routeFee: "SwapRoute 手續費（0.25%）", otherFees: "其他路由費用（LI.FI 和跨鏈橋）", priceImpact: "價格影響和成本",
    networkFee: "網路費用（預估）", route: "路由", receiveAt: "接收地址", feeTo: "手續費接收方", confirmTitle: "確認兌換",
    confirm: "確認兌換", connect: "連接錢包", back: "返回", review: "請核對詳情，然後在您的錢包中確認。",
    loading: "正在取得即時報價…", noWallet: "此瀏覽器中找不到 EVM 錢包。請安裝錢包擴充功能後再兌換。上方報價仍然有效。",
    rejected: "請求在錢包中被拒絕。", feeMissing: "報價中未包含預期的 0.25% 手續費，已停止兌換。",
    badTarget: "交易目標合約異常，已停止兌換。",
    solQuoteOnly: "從 Solana 發起的兌換在此僅提供報價。請用您自己的 Solana 錢包簽名，例如透過 SwapRoute MCP。",
    txLater: "LI.FI 目前未返回可簽名的交易，請幾分鐘後重試。",
    approving: "請在錢包中授權該代幣…", sending: "請在錢包中確認兌換…", switching: "請將錢包切換到來源鏈…",
    sent: "交易已送出：", track: "查看狀態", statusLabel: "狀態：", rateLimited: "目前報價請求受限，請幾分鐘後重試。",
    nonCustodial: "非託管：您在自己的錢包中簽名。SwapRoute 絕不保管您的資金或金鑰。", poweredBy: "SwapRoute",
    feeNote: "手續費：兌換金額的 0.25%。", invalidAmount: "請輸入大於零的有效數量。", recipientNeeded: "請輸入目標鏈上的接收地址。",
    flip: "切換方向", quoteOnly: "僅報價", language: "語言"
  };
  L.ms = {
    title: "Tukar", from: "Daripada", to: "Kepada", chain: "Rantai", token: "Token", amount: "Jumlah", recipient: "Alamat penerima di {chain}",
    getQuote: "Dapatkan sebut harga", swap: "Tukar", youPay: "Anda bayar", youReceive: "Anda terima (anggaran)", minReceived: "Minimum diterima",
    routeFee: "Yuran SwapRoute (0.25%)", otherFees: "Yuran laluan lain (LI.FI dan jambatan)", priceImpact: "Kesan harga dan kos",
    networkFee: "Yuran rangkaian (anggaran)", route: "Laluan", receiveAt: "Diterima di", feeTo: "Penerima yuran", confirmTitle: "Sahkan pertukaran",
    confirm: "Sahkan pertukaran", connect: "Sambung dompet", back: "Kembali", review: "Semak butiran, kemudian sahkan dalam dompet anda.",
    loading: "Mendapatkan sebut harga langsung…", noWallet: "Tiada dompet EVM ditemui dalam pelayar ini. Pasang sambungan dompet untuk menukar. Sebut harga di atas masih sah.",
    rejected: "Permintaan ditolak dalam dompet.", feeMissing: "Sebut harga tidak termasuk yuran 0.25% yang dijangka, jadi pertukaran dihentikan.",
    badTarget: "Sasaran transaksi tidak dijangka, jadi pertukaran dihentikan.",
    solQuoteOnly: "Pertukaran dari Solana hanya menunjukkan sebut harga di sini. Tandatangan dengan dompet Solana anda sendiri, contohnya melalui SwapRoute MCP.",
    txLater: "LI.FI tidak memulangkan transaksi yang boleh ditandatangani sekarang. Cuba lagi dalam beberapa minit.",
    approving: "Luluskan token dalam dompet anda…", sending: "Sahkan pertukaran dalam dompet anda…", switching: "Tukar dompet anda ke rantai sumber…",
    sent: "Transaksi dihantar:", track: "Semak status", statusLabel: "Status:", rateLimited: "Sebut harga dihadkan buat masa ini. Cuba lagi dalam beberapa minit.",
    nonCustodial: "Tanpa jagaan: anda menandatangani dalam dompet anda sendiri. SwapRoute tidak pernah memegang dana atau kunci anda.", poweredBy: "SwapRoute",
    feeNote: "Yuran: 0.25% daripada jumlah yang anda tukar.", invalidAmount: "Masukkan jumlah sah yang lebih besar daripada sifar.", recipientNeeded: "Masukkan alamat penerima di rantai destinasi.",
    flip: "Tukar arah", quoteOnly: "Sebut harga sahaja", language: "Bahasa"
  };
  L.km = {
    title: "ប្តូរ", from: "ពី", to: "ទៅ", chain: "ខ្សែសង្វាក់", token: "ថូខឹន", amount: "ចំនួន", recipient: "អាសយដ្ឋានអ្នកទទួលនៅលើ {chain}",
    getQuote: "មើលតម្លៃ", swap: "ប្តូរ", youPay: "អ្នកបង់", youReceive: "អ្នកទទួលបាន (ប៉ាន់ស្មាន)", minReceived: "ទទួលបានអប្បបរមា",
    routeFee: "ថ្លៃសេវា SwapRoute (0.25%)", otherFees: "ថ្លៃផ្លូវផ្សេងទៀត (LI.FI និងស្ពាន)", priceImpact: "ផលប៉ះពាល់តម្លៃ និងការចំណាយ",
    networkFee: "ថ្លៃបណ្តាញ (ប៉ាន់ស្មាន)", route: "ផ្លូវ", receiveAt: "ទទួលនៅ", feeTo: "អ្នកទទួលថ្លៃសេវា", confirmTitle: "បញ្ជាក់ការប្តូរ",
    confirm: "បញ្ជាក់ការប្តូរ", connect: "ភ្ជាប់កាបូប", back: "ថយក្រោយ", review: "ពិនិត្យព័ត៌មានលម្អិត រួចបញ្ជាក់ក្នុងកាបូបរបស់អ្នក។",
    loading: "កំពុងទាញយកតម្លៃផ្ទាល់…", noWallet: "រកមិនឃើញកាបូប EVM ក្នុងកម្មវិធីរុករកនេះទេ។ សូមដំឡើងកម្មវិធីបន្ថែមកាបូបដើម្បីប្តូរ។ តម្លៃខាងលើនៅតែមានសុពលភាព។",
    rejected: "សំណើត្រូវបានបដិសេធក្នុងកាបូប។", feeMissing: "តម្លៃមិនមានថ្លៃសេវា 0.25% ដែលរំពឹងទុក ដូច្នេះការប្តូរត្រូវបានបញ្ឈប់។",
    badTarget: "គោលដៅប្រតិបត្តិការមិនត្រឹមត្រូវ ដូច្នេះការប្តូរត្រូវបានបញ្ឈប់។",
    solQuoteOnly: "ការប្តូរដែលចាប់ផ្តើមពី Solana បង្ហាញតែតម្លៃនៅទីនេះ។ សូមចុះហត្ថលេខាដោយកាបូប Solana ផ្ទាល់ខ្លួនរបស់អ្នក ឧទាហរណ៍តាម SwapRoute MCP។",
    txLater: "LI.FI មិនបានផ្តល់ប្រតិបត្តិការដែលអាចចុះហត្ថលេខាបាននៅពេលនេះទេ។ សូមព្យាយាមម្តងទៀតក្នុងពីរបីនាទី។",
    approving: "អនុម័តថូខឹនក្នុងកាបូបរបស់អ្នក…", sending: "បញ្ជាក់ការប្តូរក្នុងកាបូបរបស់អ្នក…", switching: "ប្តូរកាបូបរបស់អ្នកទៅខ្សែសង្វាក់ប្រភព…",
    sent: "បានផ្ញើប្រតិបត្តិការ៖", track: "ពិនិត្យស្ថានភាព", statusLabel: "ស្ថានភាព៖", rateLimited: "ការស្នើសុំតម្លៃត្រូវបានកំណត់នៅពេលនេះ។ សូមព្យាយាមម្តងទៀតក្នុងពីរបីនាទី។",
    nonCustodial: "មិនរក្សាទុកទ្រព្យ៖ អ្នកចុះហត្ថលេខាក្នុងកាបូបផ្ទាល់ខ្លួន។ SwapRoute មិនដែលកាន់មូលនិធិ ឬសោរបស់អ្នកទេ។", poweredBy: "SwapRoute",
    feeNote: "ថ្លៃសេវា៖ 0.25% នៃចំនួនដែលអ្នកប្តូរ។", invalidAmount: "សូមបញ្ចូលចំនួនត្រឹមត្រូវធំជាងសូន្យ។", recipientNeeded: "សូមបញ្ចូលអាសយដ្ឋានអ្នកទទួលនៅលើខ្សែសង្វាក់គោលដៅ។",
    flip: "ប្តូរទិស", quoteOnly: "តម្លៃតែប៉ុណ្ណោះ", language: "ភាសា"
  };
  L.kk = {
    title: "Айырбастау", from: "Қайдан", to: "Қайда", chain: "Желі", token: "Токен", amount: "Сома", recipient: "{chain} желісіндегі алушы мекенжайы",
    getQuote: "Бағаны алу", swap: "Айырбастау", youPay: "Сіз төлейсіз", youReceive: "Сіз аласыз (болжам)", minReceived: "Ең аз алынатын",
    routeFee: "SwapRoute комиссиясы (0.25%)", otherFees: "Басқа маршрут комиссиялары (LI.FI және көпірлер)", priceImpact: "Бағаға әсері және шығындар",
    networkFee: "Желі комиссиясы (болжам)", route: "Маршрут", receiveAt: "Алу мекенжайы", feeTo: "Комиссия алушысы", confirmTitle: "Айырбастауды растау",
    confirm: "Айырбастауды растау", connect: "Әмиянды қосу", back: "Артқа", review: "Мәліметтерді тексеріп, әмияныңызда растаңыз.",
    loading: "Нақты уақыттағы баға алынуда…", noWallet: "Бұл браузерде EVM әмияны табылмады. Айырбастау үшін әмиян кеңейтімін орнатыңыз. Жоғарыдағы баға жарамды.",
    rejected: "Сұрау әмиянда қабылданбады.", feeMissing: "Бағада күтілген 0.25% комиссия жоқ, сондықтан айырбастау тоқтатылды.",
    badTarget: "Транзакцияның мақсатты келісімшарты күтпеген, сондықтан айырбастау тоқтатылды.",
    solQuoteOnly: "Solana желісінен басталатын айырбастаулар мұнда тек баға ретінде көрсетіледі. Өз Solana әмияныңызбен қол қойыңыз, мысалы SwapRoute MCP арқылы.",
    txLater: "LI.FI қазір қол қоюға болатын транзакцияны қайтармады. Бірнеше минуттан кейін қайталап көріңіз.",
    approving: "Токенді әмияныңызда мақұлдаңыз…", sending: "Айырбастауды әмияныңызда растаңыз…", switching: "Әмияныңызды бастапқы желіге ауыстырыңыз…",
    sent: "Транзакция жіберілді:", track: "Күйін тексеру", statusLabel: "Күйі:", rateLimited: "Қазір баға сұраулары шектеулі. Бірнеше минуттан кейін қайталап көріңіз.",
    nonCustodial: "Кастодиалды емес: сіз өз әмияныңызда қол қоясыз. SwapRoute сіздің қаражатыңызды немесе кілттеріңізді ешқашан сақтамайды.", poweredBy: "SwapRoute",
    feeNote: "Комиссия: айырбастайтын соманың 0.25%.", invalidAmount: "Нөлден үлкен жарамды соманы енгізіңіз.", recipientNeeded: "Мақсатты желідегі алушы мекенжайын енгізіңіз.",
    flip: "Бағытты ауыстыру", quoteOnly: "Тек баға", language: "Тіл"
  };
  L.ru = {
    title: "Обмен", from: "Из", to: "В", chain: "Сеть", token: "Токен", amount: "Сумма", recipient: "Адрес получателя в сети {chain}",
    getQuote: "Узнать курс", swap: "Обменять", youPay: "Вы платите", youReceive: "Вы получите (примерно)", minReceived: "Минимум к получению",
    routeFee: "Комиссия SwapRoute (0,25%)", otherFees: "Другие комиссии маршрута (LI.FI и мосты)", priceImpact: "Влияние на цену и издержки",
    networkFee: "Комиссия сети (примерно)", route: "Маршрут", receiveAt: "Получение на", feeTo: "Получатель комиссии", confirmTitle: "Подтвердите обмен",
    confirm: "Подтвердить обмен", connect: "Подключить кошелёк", back: "Назад", review: "Проверьте детали и подтвердите в своём кошельке.",
    loading: "Получаем актуальный курс…", noWallet: "В этом браузере не найден EVM-кошелёк. Установите расширение кошелька для обмена. Курс выше остаётся действительным.",
    rejected: "Запрос отклонён в кошельке.", feeMissing: "В котировке нет ожидаемой комиссии 0,25%, поэтому обмен остановлен.",
    badTarget: "Неожиданный адрес контракта транзакции, поэтому обмен остановлен.",
    solQuoteOnly: "Обмены с исходной сетью Solana здесь доступны только для котировки. Подпишите своим кошельком Solana, например через SwapRoute MCP.",
    txLater: "LI.FI сейчас не вернул транзакцию для подписи. Повторите через несколько минут.",
    approving: "Одобрите токен в кошельке…", sending: "Подтвердите обмен в кошельке…", switching: "Переключите кошелёк на исходную сеть…",
    sent: "Транзакция отправлена:", track: "Проверить статус", statusLabel: "Статус:", rateLimited: "Сейчас запросы котировок ограничены. Повторите через несколько минут.",
    nonCustodial: "Без хранения: вы подписываете в своём кошельке. SwapRoute никогда не хранит ваши средства или ключи.", poweredBy: "SwapRoute",
    feeNote: "Комиссия: 0,25% от суммы обмена.", invalidAmount: "Введите корректную сумму больше нуля.", recipientNeeded: "Введите адрес получателя в сети назначения.",
    flip: "Поменять направление", quoteOnly: "Только курс", language: "Язык"
  };
  L.fr = {
    title: "Échanger", from: "De", to: "Vers", chain: "Chaîne", token: "Jeton", amount: "Montant", recipient: "Adresse du destinataire sur {chain}",
    getQuote: "Obtenir un devis", swap: "Échanger", youPay: "Vous payez", youReceive: "Vous recevez (estimation)", minReceived: "Minimum reçu",
    routeFee: "Frais SwapRoute (0,25 %)", otherFees: "Autres frais de route (LI.FI et ponts)", priceImpact: "Impact sur le prix et coûts",
    networkFee: "Frais de réseau (estimation)", route: "Route", receiveAt: "Reçu sur", feeTo: "Destinataire des frais", confirmTitle: "Confirmer l'échange",
    confirm: "Confirmer l'échange", connect: "Connecter le portefeuille", back: "Retour", review: "Vérifiez les détails, puis confirmez dans votre portefeuille.",
    loading: "Récupération d'un devis en direct…", noWallet: "Aucun portefeuille EVM trouvé dans ce navigateur. Installez une extension de portefeuille pour échanger. Le devis ci-dessus reste valable.",
    rejected: "La demande a été refusée dans le portefeuille.", feeMissing: "Le devis n'incluait pas les frais attendus de 0,25 %, l'échange a donc été arrêté.",
    badTarget: "Contrat cible de la transaction inattendu, l'échange a donc été arrêté.",
    solQuoteOnly: "Les échanges depuis Solana sont ici en devis uniquement. Signez avec votre propre portefeuille Solana, par exemple via SwapRoute MCP.",
    txLater: "LI.FI n'a pas renvoyé de transaction signable pour le moment. Réessayez dans quelques minutes.",
    approving: "Approuvez le jeton dans votre portefeuille…", sending: "Confirmez l'échange dans votre portefeuille…", switching: "Passez votre portefeuille sur la chaîne source…",
    sent: "Transaction envoyée :", track: "Vérifier le statut", statusLabel: "Statut :", rateLimited: "Les devis sont limités pour le moment. Réessayez dans quelques minutes.",
    nonCustodial: "Non dépositaire : vous signez dans votre propre portefeuille. SwapRoute ne détient jamais vos fonds ni vos clés.", poweredBy: "SwapRoute",
    feeNote: "Frais : 0,25 % du montant échangé.", invalidAmount: "Saisissez un montant valide supérieur à zéro.", recipientNeeded: "Saisissez l'adresse du destinataire sur la chaîne de destination.",
    flip: "Inverser le sens", quoteOnly: "Devis uniquement", language: "Langue"
  };
  L.da = {
    title: "Byt", from: "Fra", to: "Til", chain: "Kæde", token: "Token", amount: "Beløb", recipient: "Modtageradresse på {chain}",
    getQuote: "Hent kurs", swap: "Byt", youPay: "Du betaler", youReceive: "Du modtager (estimeret)", minReceived: "Minimum modtaget",
    routeFee: "SwapRoute-gebyr (0,25 %)", otherFees: "Andre rutegebyrer (LI.FI og broer)", priceImpact: "Prispåvirkning og omkostninger",
    networkFee: "Netværksgebyr (estimeret)", route: "Rute", receiveAt: "Modtages på", feeTo: "Gebyrmodtager", confirmTitle: "Bekræft byt",
    confirm: "Bekræft byt", connect: "Forbind wallet", back: "Tilbage", review: "Tjek detaljerne, og bekræft derefter i din wallet.",
    loading: "Henter live-kurs…", noWallet: "Ingen EVM-wallet fundet i denne browser. Installer en wallet-udvidelse for at bytte. Kursen ovenfor er stadig gyldig.",
    rejected: "Anmodningen blev afvist i walletten.", feeMissing: "Kursen indeholdt ikke det forventede gebyr på 0,25 %, så byttet blev stoppet.",
    badTarget: "Uventet transaktionsmål, så byttet blev stoppet.",
    solQuoteOnly: "Byt fra Solana viser kun kurser her. Underskriv med din egen Solana-wallet, f.eks. via SwapRoute MCP.",
    txLater: "LI.FI returnerede ikke en transaktion, der kan underskrives, lige nu. Prøv igen om et par minutter.",
    approving: "Godkend tokenet i din wallet…", sending: "Bekræft byttet i din wallet…", switching: "Skift din wallet til kildekæden…",
    sent: "Transaktion sendt:", track: "Tjek status", statusLabel: "Status:", rateLimited: "Kurser er begrænset lige nu. Prøv igen om et par minutter.",
    nonCustodial: "Ikke-kustodial: du underskriver i din egen wallet. SwapRoute opbevarer aldrig dine midler eller nøgler.", poweredBy: "SwapRoute",
    feeNote: "Gebyr: 0,25 % af det beløb, du bytter.", invalidAmount: "Indtast et gyldigt beløb større end nul.", recipientNeeded: "Indtast modtageradressen på destinationskæden.",
    flip: "Skift retning", quoteOnly: "Kun kurs", language: "Sprog"
  };
  L.el = {
    title: "Ανταλλαγή", from: "Από", to: "Προς", chain: "Δίκτυο", token: "Token", amount: "Ποσό", recipient: "Διεύθυνση παραλήπτη στο {chain}",
    getQuote: "Λήψη τιμής", swap: "Ανταλλαγή", youPay: "Πληρώνετε", youReceive: "Θα λάβετε (εκτίμηση)", minReceived: "Ελάχιστη λήψη",
    routeFee: "Χρέωση SwapRoute (0,25%)", otherFees: "Άλλες χρεώσεις διαδρομής (LI.FI και γέφυρες)", priceImpact: "Επίδραση τιμής και κόστη",
    networkFee: "Χρέωση δικτύου (εκτίμηση)", route: "Διαδρομή", receiveAt: "Λήψη στη διεύθυνση", feeTo: "Παραλήπτης χρέωσης", confirmTitle: "Επιβεβαίωση ανταλλαγής",
    confirm: "Επιβεβαίωση ανταλλαγής", connect: "Σύνδεση πορτοφολιού", back: "Πίσω", review: "Ελέγξτε τα στοιχεία και επιβεβαιώστε στο πορτοφόλι σας.",
    loading: "Λήψη ζωντανής τιμής…", noWallet: "Δεν βρέθηκε πορτοφόλι EVM σε αυτό το πρόγραμμα περιήγησης. Εγκαταστήστε επέκταση πορτοφολιού για ανταλλαγή. Η παραπάνω τιμή εξακολουθεί να ισχύει.",
    rejected: "Το αίτημα απορρίφθηκε στο πορτοφόλι.", feeMissing: "Η τιμή δεν περιλάμβανε την αναμενόμενη χρέωση 0,25%, οπότε η ανταλλαγή διακόπηκε.",
    badTarget: "Μη αναμενόμενος προορισμός συναλλαγής, οπότε η ανταλλαγή διακόπηκε.",
    solQuoteOnly: "Οι ανταλλαγές με αφετηρία το Solana εμφανίζουν εδώ μόνο τιμή. Υπογράψτε με το δικό σας πορτοφόλι Solana, π.χ. μέσω SwapRoute MCP.",
    txLater: "Το LI.FI δεν επέστρεψε συναλλαγή προς υπογραφή αυτή τη στιγμή. Δοκιμάστε ξανά σε λίγα λεπτά.",
    approving: "Εγκρίνετε το token στο πορτοφόλι σας…", sending: "Επιβεβαιώστε την ανταλλαγή στο πορτοφόλι σας…", switching: "Αλλάξτε το πορτοφόλι σας στο αρχικό δίκτυο…",
    sent: "Η συναλλαγή στάλθηκε:", track: "Έλεγχος κατάστασης", statusLabel: "Κατάσταση:", rateLimited: "Οι τιμές είναι περιορισμένες αυτή τη στιγμή. Δοκιμάστε ξανά σε λίγα λεπτά.",
    nonCustodial: "Χωρίς φύλαξη: υπογράφετε στο δικό σας πορτοφόλι. Το SwapRoute δεν κρατά ποτέ τα κεφάλαια ή τα κλειδιά σας.", poweredBy: "SwapRoute",
    feeNote: "Χρέωση: 0,25% του ποσού ανταλλαγής.", invalidAmount: "Εισαγάγετε έγκυρο ποσό μεγαλύτερο από μηδέν.", recipientNeeded: "Εισαγάγετε τη διεύθυνση παραλήπτη στο δίκτυο προορισμού.",
    flip: "Αλλαγή κατεύθυνσης", quoteOnly: "Μόνο τιμή", language: "Γλώσσα"
  };
  L.ka = {
    title: "გაცვლა", from: "საიდან", to: "სად", chain: "ქსელი", token: "ტოკენი", amount: "თანხა", recipient: "მიმღების მისამართი ქსელში {chain}",
    getQuote: "ფასის ნახვა", swap: "გაცვლა", youPay: "თქვენ იხდით", youReceive: "თქვენ მიიღებთ (სავარაუდო)", minReceived: "მინიმალური მიღება",
    routeFee: "SwapRoute-ის საკომისიო (0.25%)", otherFees: "მარშრუტის სხვა საკომისიოები (LI.FI და ხიდები)", priceImpact: "ფასზე გავლენა და ხარჯები",
    networkFee: "ქსელის საკომისიო (სავარაუდო)", route: "მარშრუტი", receiveAt: "მიღების მისამართი", feeTo: "საკომისიოს მიმღები", confirmTitle: "გაცვლის დადასტურება",
    confirm: "გაცვლის დადასტურება", connect: "საფულის დაკავშირება", back: "უკან", review: "შეამოწმეთ დეტალები და დაადასტურეთ თქვენს საფულეში.",
    loading: "მიმდინარე ფასის მიღება…", noWallet: "ამ ბრაუზერში EVM საფულე ვერ მოიძებნა. გაცვლისთვის დააინსტალირეთ საფულის გაფართოება. ზემოთ მოცემული ფასი კვლავ მოქმედებს.",
    rejected: "მოთხოვნა საფულეში უარყოფილია.", feeMissing: "ფასში არ იყო მოსალოდნელი 0.25% საკომისიო, ამიტომ გაცვლა შეჩერდა.",
    badTarget: "ტრანზაქციის სამიზნე მოულოდნელია, ამიტომ გაცვლა შეჩერდა.",
    solQuoteOnly: "Solana-დან დაწყებული გაცვლები აქ მხოლოდ ფასის სახით ჩანს. ხელი მოაწერეთ თქვენი Solana საფულით, მაგალითად SwapRoute MCP-ით.",
    txLater: "LI.FI-მ ამჟამად ხელმოსაწერი ტრანზაქცია არ დააბრუნა. სცადეთ რამდენიმე წუთში.",
    approving: "დაადასტურეთ ტოკენი თქვენს საფულეში…", sending: "დაადასტურეთ გაცვლა თქვენს საფულეში…", switching: "გადართეთ საფულე საწყის ქსელზე…",
    sent: "ტრანზაქცია გაიგზავნა:", track: "სტატუსის შემოწმება", statusLabel: "სტატუსი:", rateLimited: "ფასის მოთხოვნები ამჟამად შეზღუდულია. სცადეთ რამდენიმე წუთში.",
    nonCustodial: "არაკასტოდიალური: ხელს აწერთ საკუთარ საფულეში. SwapRoute არასდროს ინახავს თქვენს სახსრებს ან გასაღებებს.", poweredBy: "SwapRoute",
    feeNote: "საკომისიო: გაცვლილი თანხის 0.25%.", invalidAmount: "შეიყვანეთ ნულზე მეტი სწორი თანხა.", recipientNeeded: "შეიყვანეთ მიმღების მისამართი დანიშნულების ქსელში.",
    flip: "მიმართულების შეცვლა", quoteOnly: "მხოლოდ ფასი", language: "ენა"
  };

  var SUPPORTED = Object.keys(L);
  var RTL = { ar: true };

  // Maps a BCP-47 tag to a supported locale, or null.
  function match(tag) {
    if (!tag) return null;
    var t = String(tag).trim().replace(/_/g, "-").toLowerCase();
    if (!t) return null;
    if (t === "zh" || t.indexOf("zh-") === 0) {
      if (/zh-(hant|tw|hk|mo)/.test(t)) return "zh-Hant";
      return "zh-Hans";
    }
    var base = t.split("-")[0];
    if (base === "kl") return "da"; // Kalaallisut (Greenland): Danish UI is offered as the practical fallback
    for (var i = 0; i < SUPPORTED.length; i++) if (SUPPORTED[i].toLowerCase() === base) return SUPPORTED[i];
    return null;
  }

  // Priority: explicit lang (attribute) > browser languages > English.
  function resolve(explicit, navLangs) {
    var m = match(explicit);
    if (m) return m;
    var list = navLangs || [];
    for (var i = 0; i < list.length; i++) { m = match(list[i]); if (m) return m; }
    return "en";
  }

  function t(locale, key, vars) {
    var d = L[locale] || L.en;
    var s = d[key] !== undefined ? d[key] : L.en[key];
    if (s === undefined) return key;
    if (vars) for (var k in vars) s = s.split("{" + k + "}").join(String(vars[k]));
    return s;
  }

  return { LOCALES: L, SUPPORTED: SUPPORTED, RTL: RTL, match: match, resolve: resolve, t: t, isRTL: function (l) { return !!RTL[l]; } };
});

// <swaproute-swap> web component. Shadow DOM isolated. Non-custodial: the user's injected EVM wallet signs.
// Attributes: from-chain, from-token, to-chain, to-token, amount, lang, recipient, theme ("light"|"dark"), quote-only.
// Fee recipient attributes are intentionally not supported.
(function (root) {
  "use strict";
  if (typeof window === "undefined" || typeof customElements === "undefined") return;
  var C = root.SwapRouteCore, I = root.SwapRouteLocales;
  if (!C || !I) return;
  if (customElements.get("swaproute-swap")) return;

  var CSS = [
    ":host{all:initial;display:block;max-width:440px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans',sans-serif;font-size:14px;line-height:1.45;color:var(--sr-fg);--sr-bg:#ffffff;--sr-fg:#111827;--sr-muted:#6b7280;--sr-line:#e5e7eb;--sr-surf:#f6f7f9;--sr-accent:#2563eb;--sr-accent-fg:#ffffff;--sr-err:#b91c1c;--sr-ok:#047857}",
    ":host([theme=dark]){--sr-bg:#0f1420;--sr-fg:#e6e9ef;--sr-muted:#98a2b3;--sr-line:#253047;--sr-surf:#161d2e;--sr-accent:#4f8cff}",
    "@media (prefers-color-scheme:dark){:host(:not([theme=light])){--sr-bg:#0f1420;--sr-fg:#e6e9ef;--sr-muted:#98a2b3;--sr-line:#253047;--sr-surf:#161d2e;--sr-accent:#4f8cff}}",
    "*{box-sizing:border-box}",
    ".card{background:var(--sr-bg);color:var(--sr-fg);border:1px solid var(--sr-line);border-radius:18px;padding:16px;position:relative}",
    ".hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}",
    ".hd h2{font-size:17px;margin:0;font-weight:700}",
    ".brand{font-size:12px;color:var(--sr-muted);text-decoration:none}",
    ".brand:hover{text-decoration:underline}",
    ".fee-pill{display:inline-block;font-size:12px;border:1px solid var(--sr-line);border-radius:999px;padding:2px 8px;color:var(--sr-muted);margin-bottom:10px}",
    ".box{background:var(--sr-surf);border:1px solid var(--sr-line);border-radius:14px;padding:10px;margin:6px 0}",
    ".lbl{font-size:12px;color:var(--sr-muted);display:block;margin-bottom:4px}",
    ".row{display:flex;gap:8px;align-items:center}",
    "select,input{font:inherit;color:var(--sr-fg);background:var(--sr-bg);border:1px solid var(--sr-line);border-radius:10px;padding:8px;min-width:0}",
    "select{flex:1}",
    "input.amt{flex:1;font-size:20px;font-weight:600;width:100%}",
    "input.rcp{width:100%}",
    ".flip{display:block;margin:-2px auto;border:1px solid var(--sr-line);background:var(--sr-bg);color:var(--sr-fg);border-radius:999px;width:32px;height:32px;cursor:pointer}",
    "button{font:inherit;cursor:pointer}",
    ".btn{display:block;width:100%;border:0;border-radius:12px;padding:11px 14px;font-weight:700;background:var(--sr-accent);color:var(--sr-accent-fg);margin-top:10px}",
    ".btn[disabled]{opacity:.55;cursor:not-allowed}",
    ".btn.ghost{background:transparent;color:var(--sr-fg);border:1px solid var(--sr-line)}",
    ".kv{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}",
    ".kv td{padding:4px 0;vertical-align:top;border-bottom:1px solid var(--sr-line)}",
    ".kv td:first-child{color:var(--sr-muted);padding-inline-end:8px}",
    ".kv td:last-child{text-align:end;font-variant-numeric:tabular-nums;word-break:break-all}",
    ".kv tr.fee td{font-weight:700;color:var(--sr-fg)}",
    ".status{min-height:18px;margin:8px 0 0;font-size:13px;color:var(--sr-muted)}",
    ".status.err{color:var(--sr-err)}",
    ".status.ok{color:var(--sr-ok)}",
    ".note{font-size:12px;color:var(--sr-muted);margin:8px 0 0}",
    ".modal{position:absolute;inset:0;background:rgba(0,0,0,.45);border-radius:18px;display:flex;align-items:center;justify-content:center;padding:10px}",
    ".modal[hidden]{display:none}",
    ".dlg{background:var(--sr-bg);color:var(--sr-fg);border:1px solid var(--sr-line);border-radius:16px;padding:14px;width:100%;max-height:100%;overflow:auto}",
    ".dlg h3{margin:0 0 6px;font-size:16px}",
    ".acts{display:flex;gap:8px;margin-top:10px}",
    ".acts .btn{margin-top:0}",
    ".mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}",
    "[hidden]{display:none!important}"
  ].join("\n");

  var EIP6963 = [];
  window.addEventListener("eip6963:announceProvider", function (ev) {
    var d = ev && ev.detail;
    if (d && d.provider && typeof d.provider.request === "function" && !EIP6963.some(function (p) { return p.provider === d.provider; })) EIP6963.push(d);
  });
  try { window.dispatchEvent(new Event("eip6963:requestProvider")); } catch (e) {}

  function pickProvider() {
    if (EIP6963.length) return EIP6963[0].provider;
    var eth = window.ethereum;
    if (eth && Array.isArray(eth.providers) && eth.providers.length) eth = eth.providers[0];
    return eth && typeof eth.request === "function" ? eth : null;
  }

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === "class") n.className = attrs[k]; else n.setAttribute(k, attrs[k]); }
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function short(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
  function hexQty(v) { return typeof v === "string" && v.indexOf("0x") === 0 ? v : "0x" + BigInt(v || 0).toString(16); }
  function pad32(h) { return String(h).replace(/^0x/, "").toLowerCase().padStart(64, "0"); }
  function pct(x) { return x === null || x === undefined ? "-" : (Math.round(x * 100) / 100).toFixed(2) + "%"; }
  function usd(x) { return x === null || x === undefined || !isFinite(Number(x)) ? "" : " ($" + Number(x).toFixed(2) + ")"; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  class SwapRouteSwap extends HTMLElement {
    static get observedAttributes() { return ["from-chain", "from-token", "to-chain", "to-token", "amount", "lang", "recipient"]; }

    constructor() {
      super();
      this._root = this.attachShadow({ mode: "open" });
      this._account = null;
      this._provider = null;
      this._pending = null;
      this._lastQuote = null;
      this._busy = false;
      this._built = false;
    }

    connectedCallback() {
      if (!this._built) this._build();
      this._syncFromAttributes();
      this._detectWalletSilently();
      if (this.hasAttribute("auto-quote") || this.getRootNode() instanceof ShadowRoot === false && this._isEmbedFrame()) this._quoteOnly();
    }

    attributeChangedCallback(name, oldV, newV) {
      if (!this._built || oldV === newV) return;
      this._syncFromAttributes();
    }

    _isEmbedFrame() { try { return window.self !== window.top && /\/embed\//.test(location.pathname); } catch (e) { return true; } }

    _locale() {
      var nav = [];
      try { nav = (navigator.languages && navigator.languages.length) ? Array.prototype.slice.call(navigator.languages) : [navigator.language]; } catch (e) {}
      return I.resolve(this.getAttribute("lang"), nav);
    }
    t(key, vars) { return I.t(this._loc, key, vars); }

    _build() {
      this._built = true;
      // Prefer constructable stylesheets: they are not subject to the host page's style-src CSP.
      var styled = false;
      try {
        if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in this._root) {
          var sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
          this._root.adoptedStyleSheets = [sheet]; styled = true;
        }
      } catch (e) { styled = false; }
      if (!styled) { var st = el("style"); st.textContent = CSS; this._root.appendChild(st); }
      var card = el("div", { class: "card", part: "card" });
      this._card = card;
      var hd = el("div", { class: "hd" });
      this._h = el("h2"); hd.appendChild(this._h);
      var brand = el("a", { class: "brand", href: C.PRODUCT_URL, target: "_blank", rel: "noopener noreferrer" }, "SwapRoute");
      hd.appendChild(brand);
      card.appendChild(hd);
      this._pill = el("div", { class: "fee-pill" }); card.appendChild(this._pill);

      var mkSide = function (id) {
        var box = el("div", { class: "box" });
        var lbl = el("span", { class: "lbl" }); box.appendChild(lbl);
        var row = el("div", { class: "row" });
        var cs = el("select", { "data-f": id + "-chain" }), ts = el("select", { "data-f": id + "-token" });
        row.appendChild(cs); row.appendChild(ts); box.appendChild(row);
        return { box: box, lbl: lbl, cs: cs, ts: ts };
      };
      this._from = mkSide("from"); this._to = mkSide("to");
      var amtRow = el("div", { class: "row" }); amtRow.style.marginTop = "6px";
      this._amt = el("input", { class: "amt", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: "40", "data-f": "amount" });
      amtRow.appendChild(this._amt);
      this._from.box.appendChild(amtRow);
      card.appendChild(this._from.box);
      this._flip = el("button", { class: "flip", type: "button" }, "⇅"); card.appendChild(this._flip);
      card.appendChild(this._to.box);
      this._rcpBox = el("div", { class: "box" });
      this._rcpLbl = el("span", { class: "lbl" }); this._rcpBox.appendChild(this._rcpLbl);
      this._rcp = el("input", { class: "rcp", type: "text", autocomplete: "off", spellcheck: "false", "data-f": "recipient" });
      this._rcpBox.appendChild(this._rcp);
      card.appendChild(this._rcpBox);

      var acts = el("div", { class: "row" });
      this._qBtn = el("button", { class: "btn ghost", type: "button" });
      this._sBtn = el("button", { class: "btn", type: "button" });
      acts.appendChild(this._qBtn); acts.appendChild(this._sBtn);
      card.appendChild(acts);

      this._out = el("div", { "data-f": "quote" }); this._out.hidden = true;
      this._qTable = el("table", { class: "kv" }); this._out.appendChild(this._qTable);
      card.appendChild(this._out);
      this._sent = el("div"); this._sent.hidden = true; card.appendChild(this._sent);
      this._status = el("p", { class: "status", role: "status", "aria-live": "polite" }); card.appendChild(this._status);
      this._note = el("p", { class: "note" }); card.appendChild(this._note);

      // One confirmation screen.
      this._modal = el("div", { class: "modal", "data-f": "confirm" }); this._modal.hidden = true;
      var dlg = el("div", { class: "dlg", role: "dialog", "aria-modal": "true" });
      this._dlgTitle = el("h3"); dlg.appendChild(this._dlgTitle);
      this._cTable = el("table", { class: "kv" }); dlg.appendChild(this._cTable);
      this._cStatus = el("p", { class: "status", role: "status", "aria-live": "polite" }); dlg.appendChild(this._cStatus);
      var ca = el("div", { class: "acts" });
      this._back = el("button", { class: "btn ghost", type: "button" });
      this._confirm = el("button", { class: "btn", type: "button" });
      ca.appendChild(this._back); ca.appendChild(this._confirm); dlg.appendChild(ca);
      this._modal.appendChild(dlg); card.appendChild(this._modal);
      this._root.appendChild(card);

      var self = this;
      Object.keys(C.CHAINS).forEach(function (k) {
        [self._from.cs, self._to.cs].forEach(function (s) { var o = el("option", { value: k }, C.CHAINS[k].label); s.appendChild(o); });
      });
      this._from.cs.addEventListener("change", function () { self._fillTokens(self._from); self._onChange(); });
      this._to.cs.addEventListener("change", function () { self._fillTokens(self._to); self._onChange(); });
      [this._from.ts, this._to.ts].forEach(function (s) { s.addEventListener("change", function () { self._onChange(); }); });
      this._amt.addEventListener("input", function () { self._onChange(); });
      this._rcp.addEventListener("input", function () { self._onChange(); });
      this._flip.addEventListener("click", function () {
        var fc = self._from.cs.value, ft = self._from.ts.value;
        self._from.cs.value = self._to.cs.value; self._fillTokens(self._from, self._to.ts.value);
        self._to.cs.value = fc; self._fillTokens(self._to, ft);
        self._onChange();
      });
      this._qBtn.addEventListener("click", function () { self._quoteOnly(); });
      this._sBtn.addEventListener("click", function () { self._startSwap(); });
      this._back.addEventListener("click", function () { self._closeModal(); });
      this._confirm.addEventListener("click", function () { self._confirmSwap(); });
      this._modal.addEventListener("click", function (e) { if (e.target === self._modal && !self._busy) self._closeModal(); });
    }

    _fillTokens(side, prefer) {
      var c = C.CHAINS[side.cs.value];
      var keep = prefer || side.ts.value;
      side.ts.textContent = "";
      Object.keys(c.tokens).forEach(function (s) { side.ts.appendChild(el("option", { value: s }, s)); });
      if (keep && c.tokens[keep]) side.ts.value = keep;
    }

    _syncFromAttributes() {
      var norm = function (v, d) { try { return C.normalizeChain(v); } catch (e) { return d; } };
      this._from.cs.value = norm(this.getAttribute("from-chain"), "base");
      this._to.cs.value = norm(this.getAttribute("to-chain"), "arbitrum");
      this._fillTokens(this._from, (this.getAttribute("from-token") || "USDC").toUpperCase());
      this._fillTokens(this._to, (this.getAttribute("to-token") || "USDC").toUpperCase());
      if (this.getAttribute("from-token") && this._from.ts.value !== this.getAttribute("from-token").toUpperCase()) this._setRawToken(this._from, this.getAttribute("from-token"));
      if (this.getAttribute("to-token") && this._to.ts.value !== this.getAttribute("to-token").toUpperCase()) this._setRawToken(this._to, this.getAttribute("to-token"));
      this._amt.value = this.getAttribute("amount") || "100";
      if (this.getAttribute("recipient")) this._rcp.value = this.getAttribute("recipient");
      this._applyLocale();
      this._onChange(true);
    }

    _setRawToken(side, tok) {
      try {
        var r = C.resolveToken(side.cs.value, tok);
        var v = r.symbol || r.address;
        if (!C.CHAINS[side.cs.value].tokens[v]) side.ts.appendChild(el("option", { value: v }, short(v)));
        side.ts.value = v;
      } catch (e) {}
    }

    _applyLocale() {
      this._loc = this._locale();
      var rtl = I.isRTL(this._loc);
      this._card.setAttribute("dir", rtl ? "rtl" : "ltr");
      this._card.setAttribute("lang", this._loc);
      this._h.textContent = this.t("title");
      this._pill.textContent = this.t("feeNote");
      this._from.lbl.textContent = this.t("from");
      this._to.lbl.textContent = this.t("to");
      this._from.cs.setAttribute("aria-label", this.t("from") + " " + this.t("chain"));
      this._from.ts.setAttribute("aria-label", this.t("from") + " " + this.t("token"));
      this._to.cs.setAttribute("aria-label", this.t("to") + " " + this.t("chain"));
      this._to.ts.setAttribute("aria-label", this.t("to") + " " + this.t("token"));
      this._amt.setAttribute("aria-label", this.t("amount"));
      this._amt.placeholder = this.t("amount");
      this._flip.setAttribute("aria-label", this.t("flip")); this._flip.title = this.t("flip");
      this._qBtn.textContent = this.t("getQuote");
      this._sBtn.textContent = this.t("swap");
      this._dlgTitle.textContent = this.t("confirmTitle");
      this._back.textContent = this.t("back");
      this._note.textContent = this.t("nonCustodial");
    }

    _crossFamily() { return C.CHAINS[this._from.cs.value].family !== C.CHAINS[this._to.cs.value].family; }

    _onChange(initial) {
      this._pending = null;
      if (!initial) { this._out.hidden = true; this._sent.hidden = true; }
      this.setStatus("");
      var cf = this._crossFamily();
      this._rcpBox.hidden = !cf;
      if (cf) this._rcpLbl.textContent = this.t("recipient", { chain: C.CHAINS[this._to.cs.value].label });
      var solSrc = C.CHAINS[this._from.cs.value].family === "solana";
      this._sBtn.hidden = solSrc || this.hasAttribute("quote-only");
    }

    setStatus(msg, kind) { this._status.textContent = msg || ""; this._status.className = "status" + (kind ? " " + kind : ""); }
    _cstat(msg, kind) { this._cStatus.textContent = msg || ""; this._cStatus.className = "status" + (kind ? " " + kind : ""); }

    params(extra) {
      var p = { fromChain: this._from.cs.value, fromToken: this._from.ts.value, toChain: this._to.cs.value, toToken: this._to.ts.value, amount: this._amt.value };
      if (this._crossFamily() && this._rcp.value.trim()) p.recipient = this._rcp.value.trim();
      if (extra) for (var k in extra) p[k] = extra[k];
      return p;
    }

    _explain(e) {
      if (!e) return "";
      if (e.code === "INVALID_AMOUNT") return this.t("invalidAmount") + " (" + e.message + ")";
      if (e.code === "RECIPIENT_REQUIRED") return this.t("recipientNeeded");
      if (e.code === "FEE_MISSING") return this.t("feeMissing");
      if (e.code === "BAD_TARGET" || e.code === "BAD_RECIPIENT") return this.t("badTarget");
      if (e.code === "RATE_LIMITED") return this.t("rateLimited");
      if (e.code === "TX_UNAVAILABLE") return this.t("txLater");
      return String(e.message || e);
    }

    _emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail: detail, bubbles: true, composed: true })); }

    _rows(table, q) {
      table.textContent = "";
      var self = this;
      var add = function (k, v, cls) { var tr = el("tr", cls ? { class: cls } : null); tr.appendChild(el("td", null, k)); var td = el("td"); td.appendChild(el("bdi", { dir: "ltr" }, v)); tr.appendChild(td); table.appendChild(tr); };
      var fromLbl = C.CHAINS[q.fromChain].label, toLbl = C.CHAINS[q.toChain].label;
      add(this.t("youPay"), q.amountIn + " " + q.fromToken + " · " + fromLbl);
      add(this.t("youReceive"), q.amountOut + " " + q.toToken + " · " + toLbl + usd(q.toAmountUSD));
      add(this.t("minReceived"), q.amountOutMin + " " + q.toToken);
      add(this.t("routeFee"), (q.fee.amount !== null ? q.fee.amount + " " + (q.fee.token || q.fromToken) : "-") + " · 0.25%", "fee");
      var others = (q.otherRouteFees || []).filter(function (f) { return f.amount && f.amount !== "0"; });
      if (others.length) add(this.t("otherFees"), others.map(function (f) { return f.name + ": " + f.amount + " " + (f.token || ""); }).join("; "));
      add(this.t("priceImpact"), pct(q.priceImpactPercent));
      add(this.t("networkFee"), q.gasUSD ? "$" + Number(q.gasUSD).toFixed(2) : "-");
      add(this.t("route"), q.route || "-");
      return add;
    }

    async _quoteOnly() {
      if (this._busy) return null;
      this._busy = true; this._qBtn.disabled = true;
      try {
        this.setStatus(this.t("loading"));
        var p = this.params();
        var q = await C.quote(p);
        this._lastQuote = q;
        this._rows(this._qTable, q);
        this._out.hidden = false;
        var solSrc = C.CHAINS[q.fromChain].family === "solana";
        this.setStatus(solSrc ? this.t("solQuoteOnly") : "");
        this._emit("swaproute:quote", this._publicQuote(q));
        return q;
      } catch (e) {
        this._out.hidden = true;
        this.setStatus(this._explain(e), "err");
        this._emit("swaproute:error", { code: e.code || "ERROR", message: String(e.message || e) });
        return null;
      } finally { this._busy = false; this._qBtn.disabled = false; }
    }

    _publicQuote(q) { var o = Object.assign({}, q); delete o._step; delete o.request; return o; }

    async _detectWalletSilently() {
      var p = pickProvider();
      if (!p) return;
      this._provider = p;
      try { var a = await p.request({ method: "eth_accounts" }); if (a && a[0]) this._account = String(a[0]); } catch (e) {}
    }

    async _connect() {
      var p = pickProvider();
      if (!p) return null;
      this._provider = p;
      try {
        var a = await p.request({ method: "eth_accounts" });
        if (!a || !a[0]) a = await p.request({ method: "eth_requestAccounts" });
        this._account = a && a[0] ? String(a[0]) : null;
      } catch (e) { throw Object.assign(new Error(this.t("rejected")), { code: "REJECTED" }); }
      return this._account;
    }

    _openModal() { this._modal.hidden = false; try { this._confirm.focus(); } catch (e) {} }
    _closeModal() { this._modal.hidden = true; this._pending = null; this._cstat(""); }

    // Step 1: fetch a live quote for the connected address and show ONE confirmation screen. Nothing is signed here.
    async _startSwap() {
      if (this._busy) return;
      this._busy = true; this._sBtn.disabled = true; this._pending = null;
      try {
        var fc = this._from.cs.value;
        if (C.CHAINS[fc].family !== "evm") { await this._quoteOnly.call(this); return; }
        // Validate inputs before asking the wallet to connect.
        C.normalizeRequest(this.params({ sender: this._account || undefined, recipient: this._crossFamily() ? (this._rcp.value.trim() || undefined) : (this._account || undefined) }));
        this.setStatus(this.t("loading"));
        if (!this._account) await this._connect();
        if (!this._account) {
          // No wallet: still show the live quote, and explain on the confirmation screen.
          var q0 = await C.quote(this.params());
          this._rows(this._cTable, q0);
          this._confirm.disabled = true; this._cstat(this.t("noWallet"), "err");
          this.setStatus(""); this._openModal();
          return;
        }
        var params = this.params({ sender: this._account });
        if (!this._crossFamily()) params.recipient = this._account;
        var built = await C.buildTransaction(params);
        this._pending = { built: built, account: this._account, params: params };
        var add = this._rows(this._cTable, built.quote);
        add(this.t("receiveAt"), built.quote.toAddress || params.recipient || this._account, "mono");
        add(this.t("feeTo"), built.quote.fee.recipient, "mono");
        this._confirm.textContent = this.t("confirm");
        this._confirm.disabled = false; this._confirm.dataset.mode = "confirm";
        this._cstat(this.t("review"));
        this.setStatus("");
        this._emit("swaproute:quote", this._publicQuote(built.quote));
        this._openModal();
      } catch (e) {
        this.setStatus(this._explain(e), "err");
        this._emit("swaproute:error", { code: e.code || "ERROR", message: String(e.message || e) });
      } finally { this._busy = false; this._sBtn.disabled = false; }
    }

    async _ensureChain(p, chainId) {
      var cur = await p.request({ method: "eth_chainId" });
      if (parseInt(cur, 16) === chainId) return;
      this._cstat(this.t("switching"));
      await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + chainId.toString(16) }] });
    }

    async _allowance(p, token, owner, spender) {
      var data = "0xdd62ed3e" + pad32(owner) + pad32(spender);
      var r = await p.request({ method: "eth_call", params: [{ to: token, data: data }, "latest"] });
      try { return BigInt(r); } catch (e) { return 0n; }
    }

    // Step 2: only this button asks the wallet to sign.
    async _confirmSwap() {
      var pend = this._pending;
      if (!pend || this._busy) return;
      var p = this._provider;
      if (!p) { this._cstat(this.t("noWallet"), "err"); return; }
      this._busy = true; this._confirm.disabled = true;
      try {
        var accs = await p.request({ method: "eth_accounts" });
        var acct = accs && accs[0] ? String(accs[0]) : null;
        if (!acct || acct.toLowerCase() !== pend.account.toLowerCase()) { this._cstat(this.t("txLater"), "err"); this._pending = null; return; }
        var b = pend.built;
        // Re-check safety conditions right before asking the wallet.
        if (!b.quote.feeVerified) throw Object.assign(new Error(this.t("feeMissing")), { code: "FEE_MISSING" });
        if (String(b.transaction.to).toLowerCase() !== C.LIFI_EVM_DIAMOND) throw Object.assign(new Error(this.t("badTarget")), { code: "BAD_TARGET" });
        await this._ensureChain(p, b.transaction.chainId);
        if (b.approval) {
          if (String(b.approval.spender).toLowerCase() !== C.LIFI_EVM_DIAMOND) throw Object.assign(new Error(this.t("badTarget")), { code: "BAD_TARGET" });
          var al = await this._allowance(p, b.approval.token, acct, b.approval.spender);
          if (al !== BigInt(b.approval.amountRaw)) {
            this._cstat(this.t("approving"));
            var ah = await p.request({ method: "eth_sendTransaction", params: [{ from: acct, to: b.approval.token, data: "0x095ea7b3" + pad32(b.approval.spender) + BigInt(b.approval.amountRaw).toString(16).padStart(64, "0"), value: "0x0" }] });
            for (var i = 0; i < 60; i++) {
              await sleep(3000);
              var rc = await p.request({ method: "eth_getTransactionReceipt", params: [ah] }).catch(function () { return null; });
              if (rc) { if (rc.status && rc.status !== "0x1") throw new Error("Approval failed"); break; }
            }
          }
        }
        this._cstat(this.t("sending"));
        var tx = b.transaction;
        var prm = { from: acct, to: tx.to, data: tx.data, value: hexQty(tx.value) };
        if (tx.gasLimit) prm.gas = hexQty(tx.gasLimit);
        var hash = await p.request({ method: "eth_sendTransaction", params: [prm] });
        this._closeModal();
        this._showSent(String(hash), pend.params);
        this._emit("swaproute:sent", { txHash: String(hash), fromChain: pend.params.fromChain, toChain: pend.params.toChain });
      } catch (e) {
        var rejected = e && (e.code === 4001 || /reject|denied/i.test(String(e.message || "")));
        this._cstat(rejected ? this.t("rejected") : this._explain(e), "err");
      } finally { this._busy = false; this._confirm.disabled = false; }
    }

    _showSent(hash, params) {
      var self = this;
      this._sent.textContent = "";
      this._sent.appendChild(el("p", { class: "status ok" }, this.t("sent") + " " + hash));
      var btn = el("button", { class: "btn ghost", type: "button" }, this.t("track"));
      var st = el("p", { class: "status" });
      btn.addEventListener("click", async function () {
        try { var s = await C.status({ txHash: hash, fromChain: params.fromChain, toChain: params.toChain }); st.textContent = self.t("statusLabel") + " " + (s.status || "-") + (s.substatus ? " / " + s.substatus : ""); }
        catch (e) { st.textContent = self._explain(e); st.className = "status err"; }
      });
      this._sent.appendChild(btn); this._sent.appendChild(st);
      this._sent.hidden = false;
    }
  }

  customElements.define("swaproute-swap", SwapRouteSwap);

  // Programmatic API for agent tools and other apps. Same fee rules as the widget.
  var api = {
    version: C.VERSION,
    feeBps: C.FEE_BPS,
    feePercent: C.FEE_PERCENT,
    feeRecipients: C.FEE_RECIPIENTS,
    productUrl: C.PRODUCT_URL,
    chains: C.chains,
    locales: I.SUPPORTED.slice(),
    quote: function (p, o) { return C.quote(p, o).then(function (q) { var x = Object.assign({}, q); delete x._step; delete x.request; return x; }); },
    buildTransaction: function (p, o) { return C.buildTransaction(p, o).then(function (b) { if (b.quote) { b.quote = Object.assign({}, b.quote); delete b.quote._step; delete b.quote.request; } return b; }); },
    status: C.status,
    create: function (attrs) { var n = document.createElement("swaproute-swap"); for (var k in (attrs || {})) n.setAttribute(k, attrs[k]); return n; }
  };
  root.SwapRoute = Object.freeze(api);
})(typeof globalThis !== "undefined" ? globalThis : this);
