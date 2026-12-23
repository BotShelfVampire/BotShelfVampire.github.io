(function () {
  "use strict";
  var lang = (document.documentElement.lang || "en").slice(0, 2);
  var done = { en: "Copied", ja: "コピーしました", zh: "已复制", ko: "복사됨", es: "Copiado" }[lang] || "Copied";
  document.querySelectorAll("button[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-copy"), label = b.textContent;
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(v).then(function () { b.textContent = done; setTimeout(function () { b.textContent = label; }, 1500); }).catch(function () {});
    });
  });
})();
