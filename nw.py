s=open('swap.js').read()
old='      if (!account) { btn.textContent = m.connectConfirm; btn.dataset.mode = "connect"; cstatus(""); openModal(); return; }'
assert old in s
s=s.replace(old,'      if (!account) { btn.disabled = true; cstatus(m.noWallet, true); openModal(); return; }')
open('swap.js','w').write(s)
