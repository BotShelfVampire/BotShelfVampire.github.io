import os, re
BASE="https://botshelfvampire.github.io/"
LANGS={
"en": dict(lang="en", pre="", name="English"),
"ja": dict(lang="ja", pre="ja/", name="日本語"),
"zh": dict(lang="zh-Hans", pre="zh/", name="中文"),
"ko": dict(lang="ko", pre="ko/", name="한국어"),
"es": dict(lang="es", pre="es/", name="Español"),
}
C={
"en":{
 "small": dict(slug="small-swap", amount="10", title="Swap a small amount of crypto, no account, no KYC | SwapRoute",
   desc="Swap a small amount across chains or on one chain. No account, no KYC. You sign in your own wallet, and the 0.25% fee is shown before you confirm.",
   h1="Swap a small amount, simply",
   lead="SwapRoute works for small swaps as well as large ones. There is no minimum set by SwapRoute and no account to create. Set the amount, click Swap once, check the quote on the confirmation screen, and sign in your own wallet.",
   pts=["No account and no KYC, for any swap size.","The confirmation screen shows the estimated amount, the minimum received, the price impact including fees, and the 0.25% fee.","You sign in your own wallet. SwapRoute never holds your funds. The swapped funds go to your own wallet."]),
 "large": dict(slug="large-swap", amount="10000", title="Swap a large amount quickly with no KYC | SwapRoute",
   desc="Swap a large amount without an account or KYC. Compare routes and keep the higher output, then review price impact and minimum received before signing in your own wallet.",
   h1="Swap a large amount quickly, with no KYC",
   lead="For larger swaps, the output matters most. SwapRoute asks LI.FI for the recommended route and the route with the best output, and keeps the one that returns more. The confirmation screen shows the price impact including fees and the minimum received, so you can decide before you sign.",
   pts=["No account and no KYC. Connect your wallet, click Swap once, confirm once, and sign.","Routes are compared by output, which helps keep the cost of a large swap lower.","You sign in your own wallet. SwapRoute never holds your funds. The swapped funds go to your own wallet. Only the disclosed 0.25% fee goes to the fee recipient."]),
 "liveH":"Live quote for this page", "liveNote":"Read-only quote from the public LI.FI API for the amount above. It changes with the market. Nothing is signed by loading this page.",
 "qSend":"You send", "qRecv":"Estimated received", "qMin":"Minimum received", "qImpact":"Price impact (incl. fees)", "qFee":"Route fee (0.25%)", "qRoute":"Route", "loading":"Loading live quote…",
 "other_small":"Small swaps", "other_large":"Large swaps", "home":"SwapRoute home",
},
"ja":{
 "small": dict(slug="small-swap", amount="10", title="少額の暗号資産をアカウント登録・KYCなしでスワップ | SwapRoute",
   desc="少額でもチェーンをまたいでスワップできます。アカウント登録もKYCも不要。署名はご自身のウォレットで行い、0.25%の手数料は確定前に表示されます。",
   h1="少額のスワップも、シンプルに",
   lead="SwapRouteは少額のスワップでも大口のスワップでも使えます。SwapRouteが定める最低額はなく、アカウント作成も不要です。数量を入力し、「スワップ」を1回押し、確認画面で見積もりを確かめて、ご自身のウォレットで署名します。",
   pts=["金額の大小にかかわらず、アカウント登録もKYCも不要です。","確認画面には、受取予定数量、最小受取数量、手数料込みの価格への影響、0.25%の手数料が表示されます。","署名はご自身のウォレットで行います。SwapRouteがお客様の資金を預かることはありません。スワップした資金はご自身のウォレットに届きます。"]),
 "large": dict(slug="large-swap", amount="10000", title="大口の暗号資産をKYCなしですばやくスワップ | SwapRoute",
   desc="アカウント登録やKYCなしで大口のスワップができます。ルートを比較して受取額の多い方を選び、価格への影響と最小受取数量を確認してから、ご自身のウォレットで署名します。",
   h1="大口のスワップを、KYCなしですばやく",
   lead="大口のスワップでは、受取数量がいちばん重要です。SwapRouteはLI.FIに推奨ルートと受取額が最良のルートを問い合わせ、より多く受け取れる方を採用します。確認画面には手数料込みの価格への影響と最小受取数量が表示されるので、署名する前に判断できます。",
   pts=["アカウント登録もKYCも不要です。ウォレットを接続し、「スワップ」を1回押し、1回確定して署名します。","受取数量でルートを比較するため、大口スワップのコストを抑えやすくなります。","署名はご自身のウォレットで行います。SwapRouteがお客様の資金を預かることはありません。スワップした資金はご自身のウォレットに届きます。手数料の受取先に送られるのは、表示されている0.25%の手数料だけです。"]),
 "liveH":"このページの最新見積もり", "liveNote":"上記の数量について、LI.FIの公開APIから取得した読み取り専用の見積もりです。市場によって変わります。このページを読み込んでも署名は行われません。",
 "qSend":"支払う数量", "qRecv":"受取予定数量", "qMin":"最小受取数量", "qImpact":"価格への影響（手数料込み）", "qFee":"ルート手数料（0.25%）", "qRoute":"ルート", "loading":"最新の見積もりを読み込んでいます…",
 "other_small":"少額のスワップ", "other_large":"大口のスワップ", "home":"SwapRoute ホーム",
},
"zh":{
 "small": dict(slug="small-swap", amount="10", title="小额加密货币兑换，无需账户，无需 KYC | SwapRoute",
   desc="小额也可以跨链或同链兑换。无需账户，无需 KYC。您在自己的钱包中签名，0.25% 手续费在确认前显示。",
   h1="小额兑换，同样简单",
   lead="SwapRoute 既适合小额兑换，也适合大额兑换。SwapRoute 不设最低金额，也无需创建账户。输入数量，点击一次“兑换”，在确认界面核对报价，然后在您自己的钱包中签名。",
   pts=["无论金额大小，都无需账户，无需 KYC。","确认界面显示预计收到的数量、最少收到的数量、含手续费的价格影响以及 0.25% 手续费。","您在自己的钱包中签名。SwapRoute 绝不托管您的资金。兑换后的资金会进入您自己的钱包。"]),
 "large": dict(slug="large-swap", amount="10000", title="大额加密货币兑换，无需 KYC，快速完成 | SwapRoute",
   desc="无需账户或 KYC 即可进行大额兑换。比较路由并保留输出更多的一条，在自己的钱包签名前查看价格影响和最少收到数量。",
   h1="大额兑换，无需 KYC，快速完成",
   lead="大额兑换最看重到手数量。SwapRoute 向 LI.FI 请求推荐路由和输出最佳的路由，并保留返回更多的一条。确认界面显示含手续费的价格影响和最少收到数量，便于您在签名前做出判断。",
   pts=["无需账户，无需 KYC。连接钱包，点击一次“兑换”，确认一次，然后签名。","按输出数量比较路由，有助于降低大额兑换的成本。","您在自己的钱包中签名。SwapRoute 绝不托管您的资金。兑换后的资金会进入您自己的钱包。只有已明示的 0.25% 手续费会发送到手续费收款地址。"]),
 "liveH":"本页实时报价", "liveNote":"针对上述数量，来自 LI.FI 公共 API 的只读报价。报价会随市场变化。加载本页不会进行任何签名。",
 "qSend":"支付", "qRecv":"预计收到", "qMin":"最少收到", "qImpact":"价格影响（含手续费）", "qFee":"路由手续费（0.25%）", "qRoute":"路由", "loading":"正在加载实时报价…",
 "other_small":"小额兑换", "other_large":"大额兑换", "home":"SwapRoute 首页",
},
"ko":{
 "small": dict(slug="small-swap", amount="10", title="소액 암호화폐 스왑, 계정 없이 KYC 없이 | SwapRoute",
   desc="소액도 체인 간 또는 동일 체인에서 스왑할 수 있습니다. 계정도 KYC도 필요 없습니다. 서명은 본인 지갑에서 하며 0.25% 수수료는 확정 전에 표시됩니다.",
   h1="소액 스왑도 간단하게",
   lead="SwapRoute는 소액 스왑과 대규모 스왑 모두에 사용할 수 있습니다. SwapRoute가 정한 최소 금액은 없고 계정을 만들 필요도 없습니다. 수량을 입력하고 스왑을 한 번 누른 뒤 확인 화면에서 견적을 확인하고 본인 지갑에서 서명합니다.",
   pts=["금액 크기와 관계없이 계정 가입도 KYC도 필요 없습니다.","확인 화면에는 예상 수령액, 최소 수령액, 수수료를 포함한 가격 영향, 0.25% 수수료가 표시됩니다.","서명은 본인 지갑에서 합니다. SwapRoute는 사용자의 자금을 절대 보관하지 않습니다. 스왑된 자금은 본인 지갑으로 들어갑니다."]),
 "large": dict(slug="large-swap", amount="10000", title="대규모 암호화폐 스왑, KYC 없이 빠르게 | SwapRoute",
   desc="계정이나 KYC 없이 대규모 스왑을 할 수 있습니다. 경로를 비교해 더 많이 받는 쪽을 선택하고, 가격 영향과 최소 수령액을 확인한 뒤 본인 지갑에서 서명합니다.",
   h1="대규모 스왑을 KYC 없이 빠르게",
   lead="대규모 스왑에서는 받는 수량이 가장 중요합니다. SwapRoute는 LI.FI에 추천 경로와 最良 출력 경로를 요청하고 더 많이 돌려주는 경로를 사용합니다. 확인 화면에 수수료를 포함한 가격 영향과 최소 수령액이 표시되어 서명 전에 판단할 수 있습니다.",
   pts=["계정도 KYC도 필요 없습니다. 지갑을 연결하고 스왑을 한 번 누른 뒤 한 번 확정하고 서명합니다.","받는 수량으로 경로를 비교하므로 대규모 스왑의 비용을 줄이는 데 도움이 됩니다.","서명은 본인 지갑에서 합니다. SwapRoute는 사용자의 자금을 절대 보관하지 않습니다. 스왑된 자금은 본인 지갑으로 들어갑니다. 수수료 수취 주소로는 공개된 0.25% 수수료만 전송됩니다."]),
 "liveH":"이 페이지의 실시간 견적", "liveNote":"위 수량에 대해 LI.FI 공개 API에서 가져온 읽기 전용 견적입니다. 시장에 따라 바뀝니다. 이 페이지를 불러와도 서명은 이루어지지 않습니다.",
 "qSend":"지불", "qRecv":"예상 수령", "qMin":"최소 수령", "qImpact":"가격 영향 (수수료 포함)", "qFee":"라우팅 수수료 (0.25%)", "qRoute":"경로", "loading":"실시간 견적을 불러오는 중…",
 "other_small":"소액 스왑", "other_large":"대규모 스왑", "home":"SwapRoute 홈",
},
"es":{
 "small": dict(slug="small-swap", amount="10", title="Swap de una cantidad pequeña de cripto, sin cuenta ni KYC | SwapRoute",
   desc="Haz un swap pequeño en una cadena o entre cadenas. Sin cuenta ni KYC. Firmas en tu propia wallet y la comisión del 0,25 % se muestra antes de confirmar.",
   h1="Un swap pequeño, sin complicaciones",
   lead="SwapRoute sirve tanto para swaps pequeños como grandes. SwapRoute no fija un importe mínimo y no hay que crear una cuenta. Indica la cantidad, pulsa Swap una vez, revisa la cotización en la pantalla de confirmación y firma en tu propia wallet.",
   pts=["Sin cuenta ni KYC, para cualquier tamaño de swap.","La pantalla de confirmación muestra lo que recibirás, el mínimo recibido, el impacto en el precio con comisiones y la comisión del 0,25 %.","Firmas en tu propia wallet. SwapRoute nunca custodia tus fondos. Los fondos del swap llegan a tu propia wallet."]),
 "large": dict(slug="large-swap", amount="10000", title="Swap de una cantidad grande rápido y sin KYC | SwapRoute",
   desc="Haz un swap grande sin cuenta ni KYC. Compara rutas y quédate con la de mayor salida; revisa el impacto en el precio y el mínimo recibido antes de firmar en tu propia wallet.",
   h1="Un swap grande, rápido y sin KYC",
   lead="En los swaps grandes, lo que más importa es cuánto recibes. SwapRoute pide a LI.FI la ruta recomendada y la ruta con mejor salida, y se queda con la que devuelve más. La pantalla de confirmación muestra el impacto en el precio con comisiones y el mínimo recibido, para que decidas antes de firmar.",
   pts=["Sin cuenta ni KYC. Conecta tu wallet, pulsa Swap una vez, confirma una vez y firma.","Las rutas se comparan por la salida, lo que ayuda a reducir el coste de un swap grande.","Firmas en tu propia wallet. SwapRoute nunca custodia tus fondos. Los fondos del swap llegan a tu propia wallet. Solo la comisión declarada del 0,25 % va al destinatario de la comisión."]),
 "liveH":"Cotización en vivo de esta página", "liveNote":"Cotización de solo lectura de la API pública de LI.FI para la cantidad indicada. Cambia con el mercado. Cargar esta página no firma nada.",
 "qSend":"Pagas", "qRecv":"Recibes (estimado)", "qMin":"Mínimo recibido", "qImpact":"Impacto en el precio (incl. comisiones)", "qFee":"Comisión de ruta (0,25 %)", "qRoute":"Ruta", "loading":"Cargando cotización en vivo…",
 "other_small":"Swaps pequeños", "other_large":"Swaps grandes", "home":"Inicio de SwapRoute",
},
}
# fix typos
C["ko"]["large"]["lead"]=C["ko"]["large"]["lead"].replace("最良","최적")
C["ko"]["liveNote"]=C["ko"]["liveNote"].replace("바뀝니다","바뀝니다")

def esc(s): return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace('"','&quot;')

urls=[]
for lk,L in LANGS.items():
    home=open(L["pre"]+"index.html").read()
    t=C[lk]
    swap_start=home.index('<div class="swap" aria-labelledby="sw-title">')
    swap_end=home.index('</div></section>', swap_start)
    swap=home[swap_start:swap_end]
    mstart=home.index('<div class="modal" id="sw-modal" hidden>')
    mend=home.index('<footer>')
    modal=home[mstart:mend]
    head_end=home.index('</head>')
    for kind in ["small","large"]:
        P=t[kind]
        path=L["pre"]+P["slug"]+"/"
        depth="../" * (2 if L["pre"] else 1)
        root=depth
        h=home[:head_end]
        h=re.sub(r"<title>.*?</title>", "<title>"+esc(P["title"])+"</title>", h, flags=re.S)
        h=re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="'+esc(P["desc"])+'">', h)
        h=re.sub(r'<link rel="canonical" href="[^"]*">', '<link rel="canonical" href="'+BASE+path+'">', h)
        h=re.sub(r'\n  <link rel="alternate"[^>]*>', '', h)
        alts="".join('\n  <link rel="alternate" hreflang="'+LANGS[k]["lang"]+'" href="'+BASE+LANGS[k]["pre"]+P["slug"]+'/">' for k in LANGS)
        h=h.replace('<link rel="canonical" href="'+BASE+path+'">', '<link rel="canonical" href="'+BASE+path+'">'+alts+'\n  <link rel="alternate" hreflang="x-default" href="'+BASE+P["slug"]+'/">')
        h=re.sub(r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="'+esc(P["title"])+'">', h)
        h=re.sub(r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="'+esc(P["desc"])+'">', h)
        h=re.sub(r'<meta property="og:url" content="[^"]*">', '<meta property="og:url" content="'+BASE+path+'">', h)
        h=h.replace('href="style.css"','href="'+root+'style.css"').replace('href="favicon.svg"','href="'+root+'favicon.svg"')
        # swap panel default amount
        sw=re.sub(r'(<input id="sw-amt" class="amount" type="text" inputmode="decimal" value=")[^"]*"', lambda m: m.group(1)+P["amount"]+'"', swap)
        langs="".join('<a href="'+root+LANGS[k]["pre"]+P["slug"]+'/" lang="'+LANGS[k]["lang"]+'"'+(' aria-current="page"' if k==lk else '')+'>'+LANGS[k]["name"]+'</a>' for k in LANGS)
        other = "large" if kind=="small" else "small"
        body = ('<body data-autoload-quote="1">\n<header class="top"><div class="wrap">\n  <a class="brand" href="'+root+L["pre"]+'"><img src="'+root+'favicon.svg" alt="" width="26" height="26">SwapRoute</a>\n'
                '  <nav class="main"><a href="#swap">Swap</a><a href="'+root+L["pre"]+C[lk]["small" if other=="small" else "large"]["slug"]+'/">'+(t["other_small"] if other=="small" else t["other_large"])+'</a><a href="'+root+L["pre"]+'#tools">'+t["home"]+'</a></nav>\n'
                '  <div class="langs">'+langs+'</div>\n</div></header>\n<main>\n'
                '<section class="hero" id="swap"><div class="wrap hero-grid">\n  <div class="hero-copy">\n    <p class="eyebrow">SwapRoute · LI.FI</p>\n    <h1>'+esc(P["h1"])+'</h1>\n    <p class="lead">'+esc(P["lead"])+'</p>\n    <ul class="points">'+"".join("<li>"+esc(x)+"</li>" for x in P["pts"])+"</ul>\n  </div>\n  "+sw+"</div></section>\n\n"
                '<section id="live-quote"><div class="wrap">\n  <h2>'+esc(t["liveH"])+'</h2>\n  <p class="sub">'+esc(t["liveNote"])+'</p>\n'
                '  <table class="kv live"><tbody>\n'
                '    <tr><td>'+esc(t["qSend"])+'</td><td id="lq-send">-</td></tr>\n'
                '    <tr><td>'+esc(t["qRecv"])+'</td><td id="lq-recv">-</td></tr>\n'
                '    <tr><td>'+esc(t["qMin"])+'</td><td id="lq-min">-</td></tr>\n'
                '    <tr><td>'+esc(t["qImpact"])+'</td><td id="lq-impact">-</td></tr>\n'
                '    <tr><td>'+esc(t["qFee"])+'</td><td id="lq-fee">-</td></tr>\n'
                '    <tr><td>'+esc(t["qRoute"])+'</td><td id="lq-route">-</td></tr>\n'
                '  </tbody></table>\n  <p class="status" id="lq-status" role="status">'+esc(t["loading"])+'</p>\n</div></section>\n</main>\n'
                + modal + '<footer><div class="wrap">SwapRoute · MIT · <a href="'+root+L["pre"]+'">'+esc(t["home"])+'</a></div></footer>\n'
                '<script src="'+root+'swap.js" defer><\/script>\n</body>\n</html>\n')
        os.makedirs(path, exist_ok=True)
        open(path+"index.html","w").write(h+"</head>\n"+body)
        urls.append(BASE+path)
print("\n".join(urls))
