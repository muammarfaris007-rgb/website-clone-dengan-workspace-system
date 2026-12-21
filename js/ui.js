// Perilaku bersama semua halaman: fokus keyboard di jendela (modal), pesan status untuk pembaca layar,
// dan pesan kesalahan di bawah kolom formulir yang wajib diisi.
(() => {
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]'); };
  const focusables = root => [...root.querySelectorAll(FOCUSABLE)].filter(visible);
  const openModals = () => [...document.querySelectorAll('.modal-back.open')].filter(visible);
  const opener = new WeakMap();

  // ---------- Jendela: fokus masuk, Tab berputar di dalam, fokus kembali ke tombol pembuka ----------
  // elemen terakhir yang difokus di luar jendela (kode halaman kadang memindahkan fokus ke jendela sebelum onOpen jalan)
  let lastOutside = null;
  document.addEventListener('focusin', e => { if (!e.target.closest || !e.target.closest('.modal-back')) lastOutside = e.target; }, true);
  function onOpen(back) {
    const prev = document.activeElement;
    const from = prev && prev !== document.body && !back.contains(prev) ? prev : lastOutside;
    if (from) opener.set(back, from);
    const dlg = back.querySelector('.modal') || back;
    if (!dlg.getAttribute('role')) dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    // beri kesempatan kode halaman memfokuskan kolom tertentu lebih dulu
    setTimeout(() => {
      if (!back.classList.contains('open') || back.contains(document.activeElement)) return;
      const list = focusables(dlg);
      const first = list.find(el => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !el.readOnly) || list.find(el => !el.hasAttribute('data-close')) || list[0];
      if (first) first.focus({ preventScroll: true });
      else { dlg.setAttribute('tabindex', '-1'); dlg.focus({ preventScroll: true }); }
    }, 30);
  }
  function onClose(back) {
    const el = opener.get(back);
    opener.delete(back);
    setTimeout(() => {
      const a = document.activeElement;
      if (openModals().length) return;
      if (a && a !== document.body && !back.contains(a)) return; // kode halaman sudah memindahkan fokus
      if (el && el.isConnected && visible(el)) el.focus({ preventScroll: true });
    }, 30);
  }
  const seen = new WeakMap();
  const watch = back => {
    if (seen.has(back)) return;
    seen.set(back, back.classList.contains('open'));
    new MutationObserver(() => {
      const now = back.classList.contains('open');
      if (now === seen.get(back)) return;
      seen.set(back, now);
      now ? onOpen(back) : onClose(back);
    }).observe(back, { attributes: true, attributeFilter: ['class'] });
  };
  const scan = () => document.querySelectorAll('.modal-back').forEach(watch);
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const mods = openModals(); if (!mods.length) return;
    const back = mods[mods.length - 1], dlg = back.querySelector('.modal') || back;
    const list = focusables(dlg); if (!list.length) { e.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1], a = document.activeElement;
    if (!dlg.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  });

  // Esc menutup jendela teratas bila halaman belum menanganinya (lewat tombol tutupnya, supaya pembersihan halaman tetap jalan)
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const mods = openModals(); if (!mods.length) return;
    const back = mods[mods.length - 1];
    setTimeout(() => {
      if (e.defaultPrevented || !back.classList.contains('open')) return;
      const btn = [...back.querySelectorAll('[data-close]')].find(visible);
      if (btn) btn.click(); else back.classList.remove('open');
    }, 0);
  });

  // ---------- Pesan status (toast) dibacakan pembaca layar ----------
  const markToast = () => document.querySelectorAll('.toast').forEach(t => { if (!t.hasAttribute('role')) { t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); } });

  // ---------- Kolom wajib yang kosong/tidak valid: pesan merah di bawah kolom ----------
  let lastToast = 0;
  function showToast(msg) {
    const t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(showToast._t); showToast._t = setTimeout(() => t.classList.remove('show'), 3500);
  }
  const labelOf = el => ((el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('aria-label') || el.name || 'kolom').replace(/\s+/g, ' ').trim();
  let firstInvalidAt = 0;
  document.addEventListener('invalid', e => {
    const el = e.target; if (!el || !el.id) return;
    // pesan sendiri (bahasa Indonesia) di bawah kolom menggantikan balon bawaan browser
    e.preventDefault();
    if (Date.now() - firstInvalidAt > 300) {
      firstInvalidAt = Date.now();
      setTimeout(() => { if (visible(el)) { el.focus(); el.scrollIntoView({ block: 'center' }); } }, 0);
    }
    el.setAttribute('aria-invalid', 'true');
    let msg = document.getElementById(el.id + '-err');
    if (!msg) {
      msg = document.createElement('small'); msg.className = 'field-err'; msg.id = el.id + '-err';
      el.insertAdjacentElement('afterend', msg);
      const d = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
      if (!d.includes(msg.id)) el.setAttribute('aria-describedby', [...d, msg.id].join(' '));
    }
    msg.textContent = el.validity.valueMissing ? `${labelOf(el)} wajib diisi.` : (el.validationMessage || 'Isian belum sesuai.');
    if (Date.now() - lastToast > 800) { lastToast = Date.now(); showToast(`Periksa kolom "${labelOf(el)}"`); }
  }, true);
  const clearErr = e => {
    const el = e.target; if (!el || el.getAttribute('aria-invalid') !== 'true') return;
    if (el.validity && !el.validity.valid) return;
    el.removeAttribute('aria-invalid');
    const msg = document.getElementById(el.id + '-err'); if (msg) msg.remove();
  };
  document.addEventListener('input', clearErr, true);
  document.addEventListener('change', clearErr, true);

  const init = () => { scan(); markToast(); new MutationObserver(markToast).observe(document.body, { childList: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
