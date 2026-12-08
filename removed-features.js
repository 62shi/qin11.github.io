/* Mochi 字卡 · 精简版兜底屏蔽层
   在全部外置脚本之后执行：把已移除 11 个功能的任何残留入口彻底屏蔽，
   不删除 DOM（保证其余脚本的 getElementById 全部有效），只做隐藏与函数置空。 */
(function () {
  var APPS = ["divination","cjian","tongpin","shenshou","accounting","memo-arc","my-arc","room","eat","piggy","pomo"];
  var PAGES = ["page-divine","page-cjian","page-room","page-accounting","page-memo-arc","page-my-arc","page-tongpin","page-shenshou","page-eat","page-piggy","page-pomodoro","page-pmp-chat","chat-divine-panel"];
  var KEYS = ["sync","reach","cjian","room","piggy","pomo"];
  var ROW_IDS = ["row-open-divination","row-entry-cjian-first","more-divine","more-cjian","more-room",
    "dcf-prob-sync","dcf-prob-reach","dcf-prob-cjian","dcf-prob-room","dcf-prob-piggy","dcf-prob-pomo",
    "dcf-prob-sync-rs","dcf-prob-reach-rs","dcf-prob-cjian-rs","dcf-prob-room-rs","dcf-prob-piggy-rs","dcf-prob-pomo-rs"];
  function mark(el) { if (el && el.setAttribute) el.setAttribute('data-mochi-removed', '1'); }
  function ensureP3Fallback() {
    try {
      var box = document.getElementById('desktop-pages');
      var p3 = document.querySelector('[data-desk-widget="p3apps"]');
      if (!box || !p3) return;
      if (p3.closest && p3.closest('.page-slide') && !p3.closest('#desk-widget-pool')) return;
      try {
        var s = window.activeStore ? window.activeStore() : null;
        if (s) { var n = parseInt(s.get('desk-page-count'), 10); if (isNaN(n) || n < 3) s.set('desk-page-count', '3'); }
      } catch (e2) {}
      var slides = box.querySelectorAll('.page-slide'), third;
      if (slides.length >= 3) third = slides[2];
      else { third = document.createElement('div'); third.className = 'page-slide desk-page third'; third.setAttribute('data-desk', '2'); box.appendChild(third); }
      var hint = third.querySelector('.desk-page-hint'), addBtn = third.querySelector('.desk-page-add');
      if (hint && hint.parentNode) hint.parentNode.removeChild(hint);
      if (addBtn && addBtn.parentNode) addBtn.parentNode.removeChild(addBtn);
      third.appendChild(p3);
      if (window.deskRebuild) window.deskRebuild();
    } catch (e3) {}
  }
  function sweep() {
    ensureP3Fallback();
    try {
      APPS.forEach(function (a) {
        document.querySelectorAll('.app[data-app="' + a + '"], [data-desk-widget="app-' + a + '"]').forEach(mark);
      });
      PAGES.forEach(function (id) { var p = document.getElementById(id); if (p) { mark(p); p.hidden = true; } });
      ROW_IDS.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) {
          var row = el.closest ? (el.closest('.gs-row') || el.closest('.set-row') || el.closest('.more-item') || el) : el;
          mark(row); mark(el);
        }
      });
      document.querySelectorAll('.cc-tab[data-type]').forEach(function (t) {
        if (KEYS.indexOf(t.getAttribute('data-type')) >= 0) mark(t);
      });
      document.querySelectorAll('.fav-tab[data-htab="divine"]').forEach(mark);
      // 主页「占卜记录」卡片 / 说明文字里残留的独立区块
      document.querySelectorAll('.cal-card').forEach(function (c) {
        if (c.textContent && c.textContent.indexOf('占卜记录') >= 0) mark(c);
      });
      // 兜底：任何文本节点恰好是已移除功能名的独立小标题块
      Array.prototype.forEach.call(document.querySelectorAll('.lic-li, .gs-sub, .sm-set-hint'), function (el) {
        var t = (el.textContent || '').trim();
        if (/^【(记账|吃什么|存钱罐|番茄钟|同频|伸手|此间|梦角档案|我的档案|房间)】/.test(t)) mark(el);
      });
    } catch (e) {}
    // 已移除功能的全局打开函数一律置空（防止任何残留路径误开）
    try {
      ["openRoom","closeRoom","openCjian","closeCjian","openNarc","openNarcShared","openMyArc","closeMyArc",
       "divineRenderTargets","divineSaveToHomeHistory","divineGetTarget","cjianRefresh","cjianPerceive",
       "cjianNoteChat","cjianNoteOpen","accRemindTick","openDivinePage"].forEach(function (fn) {
        if (typeof window[fn] === 'function') window[fn] = function () { return null; };
      });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(sweep, 0); });
  else setTimeout(sweep, 0);
  // 动态注入/装修重建后再扫一次
  document.addEventListener('mochi-restore-done', function () { setTimeout(sweep, 60); });
  document.addEventListener('contact-switched', function () { setTimeout(sweep, 60); });
  document.addEventListener('decor-exited', function () { setTimeout(sweep, 60); });
  try { if (window.__mochiLoaded) window.__mochiLoaded.push('removed-features.js'); } catch (e) {}
})();
