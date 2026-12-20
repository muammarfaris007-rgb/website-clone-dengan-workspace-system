// Tombol ikon gaya teks: huruf, warna huruf, ukuran huruf, spasi baris dan paragraf.
// Dipakai di toolbar isi surat (bisa untuk teks terpilih) dan di panel Kelengkapan Surat.
const StyleBar = (() => {
  const ICON = {
    font: '<path d="M4 19 9.5 5h1L16 19M6.3 14h7.4"/><path d="M17 19v-6.5a2.5 2.5 0 0 1 5 0V19M17 15.5h5" opacity=".7"/>',
    color: '<path d="M6 16 11.5 3h1L18 16M8 11.5h8"/><rect x="3" y="18.5" width="18" height="3" rx="1" fill="var(--sb-color, #c00000)" stroke="none"/>',
    size: '<path d="M3 19 8 6h1l5 13M4.8 14.5h7.4"/><path d="M17 8l2.5-3L22 8M17 16l2.5 3 2.5-3" />',
    spacing: '<path d="M10 6h11M10 10h11M10 14h11M10 18h11"/><path d="M3.5 8 5.5 5.5 7.5 8M3.5 16l2 2.5 2-2.5M5.5 6v12"/>',
  };
  const TITLE = { font: 'Jenis huruf', color: 'Warna huruf', size: 'Ukuran huruf', spacing: 'Spasi baris dan paragraf' };
  const SIZES = [8, 9, 10, 10.5, 11, 11.5, 12, 13, 14, 16, 18, 20, 24];
  const LINES = [1, 1.15, 1.5, 2, 2.5, 3];
  const COLORS = ['#000000', '#404040', '#7f7f7f', '#1f3864', '#2f5496', '#0070c0', '#c00000', '#ff0000', '#833c0b', '#bf8f00', '#375623', '#00b050', '#7030a0'];
  const SCOPE_LABEL = { sel: 'Teks terpilih', isi: 'Seluruh isi surat', kel: 'Kelengkapan surat' };
  const GAYA = /^\[gaya ([^\]]*)\]([\s\S]*)\[\/gaya\]$/;

  function buttons() {
    return Object.keys(ICON).map(k => `<button type="button" data-sb="${k}" title="${TITLE[k]}" aria-label="${TITLE[k]}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg></button>`).join('');
  }

  // root: wadah tombol. scopes: ['sel','isi'] atau ['kel']. editor/insertText untuk teks terpilih.
  function attach({ root, scopes, getDoc, onChange, editor, insertText, toast, ignoreLock }) {
    root.insertAdjacentHTML('beforeend', buttons());
    const pop = document.createElement('div');
    pop.className = 'tb-pop sb-pop'; pop.hidden = true;
    root.appendChild(pop);
    let scope = null;

    const hasSel = () => editor && editor.selectionEnd > editor.selectionStart;
    const styleOf = sc => ((getDoc().style || {})[sc]) || {};
    const locked = () => !ignoreLock && Store.isFormatLocked && Store.isFormatLocked();

    function close() { pop.hidden = true; pop.innerHTML = ''; delete pop.dataset.for; }
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && !root.contains(e.target)) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) close(); });

    // simpan gaya bagian (isi / kelengkapan)
    function setScope(sc, patch) {
      if (locked()) return toast('Format dikunci admin. Gaya bagian surat tidak bisa diubah.');
      const d = getDoc();
      const cur = { ...((d.style || {})[sc] || {}) };
      Object.entries(patch).forEach(([k, v]) => { if (v === '' || v == null) delete cur[k]; else cur[k] = v; });
      onChange({ ...(d.style || {}), [sc]: cur });
    }
    // gaya teks terpilih: [gaya huruf=...; ukuran=...; warna=...]teks[/gaya]
    function setSelection(patch) {
      const v = editor.value, a = editor.selectionStart, b = editor.selectionEnd;
      let text = v.slice(a, b), opts = {};
      const m = text.match(GAYA);
      if (m) { opts = Formatter.gayaOpts(m[1]); text = m[2]; }
      Object.entries(patch).forEach(([k, val]) => { if (val === '' || val == null) delete opts[k]; else opts[k] = val; });
      const parts = [];
      if (opts.font) parts.push(`huruf=${opts.font}`);
      if (opts.size) parts.push(`ukuran=${opts.size}`);
      if (opts.color) parts.push(`warna=${opts.color}`);
      const out = parts.length ? `[gaya ${parts.join('; ')}]${text}[/gaya]` : text;
      insertText(out);
      editor.setSelectionRange(a, a + out.length);
    }
    function apply(patch) {
      if (scope === 'sel') { if (!hasSel()) return toast('Pilih (blok) teks di editor dulu'); setSelection(patch); }
      else setScope(scope, patch);
      draw(pop.dataset.for);
    }

    function scopeTabs(kind) {
      const list = kind === 'spacing' ? scopes.filter(s => s !== 'sel') : scopes;
      if (list.length < 2) return '';
      return `<div class="sb-scope" role="tablist">${list.map(s => `<button type="button" role="tab" data-scope="${s}" aria-selected="${s === scope}">${SCOPE_LABEL[s]}</button>`).join('')}</div>`;
    }
    function current(kind) {
      if (scope === 'sel') {
        const m = hasSel() && editor.value.slice(editor.selectionStart, editor.selectionEnd).match(GAYA);
        return m ? Formatter.gayaOpts(m[1]) : {};
      }
      return styleOf(scope);
    }
    function body(kind) {
      const c = current(kind);
      if (kind === 'font') {
        const fonts = Object.keys(Formatter.FONT_STACK);
        return `<div class="sb-list">${['', ...fonts].map(f => `<button type="button" class="sb-opt${(c.font || '') === f ? ' on' : ''}" data-set="font" data-v="${escapeHtml(f)}"
          ${f ? `style="font-family:${escapeHtml(Formatter.FONT_STACK[f])}"` : ''}>${f ? escapeHtml(f) : 'Ikuti format surat'}</button>`).join('')}</div>`;
      }
      if (kind === 'size') {
        return `<div class="sb-grid">${SIZES.map(n => `<button type="button" class="sb-opt${Number(c.size) === n ? ' on' : ''}" data-set="size" data-v="${n}">${n}</button>`).join('')}</div>
          <label class="sb-row">Ukuran lain (pt)<input type="number" min="6" max="72" step="0.5" data-input="size" value="${c.size || ''}"></label>
          <button type="button" class="btn btn-sm btn-ghost" data-set="size" data-v="">Ikuti format surat</button>`;
      }
      if (kind === 'color') {
        return `<div class="sb-swatches">${COLORS.map(col => `<button type="button" class="sb-sw${(c.color || '').toLowerCase() === col ? ' on' : ''}" data-set="color" data-v="${col}" style="background:${col}" title="${col}" aria-label="Warna ${col}"></button>`).join('')}</div>
          <label class="sb-row">Warna lain<input type="color" data-input="color" value="${/^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#000000'}"></label>
          <button type="button" class="btn btn-sm btn-ghost" data-set="color" data-v="">Otomatis (hitam)</button>`;
      }
      // spasi baris dan paragraf
      const num = v => v === '' || v == null ? '' : v;
      return `<div class="sb-sub">Spasi baris</div>
        <div class="sb-grid">${LINES.map(n => `<button type="button" class="sb-opt${Number(c.line) === n ? ' on' : ''}" data-set="line" data-v="${n}">${n % 1 ? n : n.toFixed(1)}</button>`).join('')}</div>
        <div class="sb-two">
          <label class="sb-row">Sebelum paragraf (pt)<input type="number" min="0" max="72" step="1" data-input="before" value="${num(c.before)}" placeholder="0"></label>
          <label class="sb-row">Sesudah paragraf (pt)<input type="number" min="0" max="72" step="1" data-input="after" value="${num(c.after)}" placeholder="6"></label>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-reset-spacing>Ikuti format surat</button>`;
    }
    function draw(kind) {
      pop.innerHTML = `<b class="sb-title">${TITLE[kind]}</b>${scopeTabs(kind)}${body(kind)}
        ${scope !== 'sel' && locked() ? '<p class="sb-note">Format dikunci admin.</p>' : ''}`;
      pop.dataset.for = kind;
    }
    function open(btn, kind) {
      const allowed = kind === 'spacing' ? scopes.filter(s => s !== 'sel') : scopes;
      if (!scope || !allowed.includes(scope)) scope = allowed[0];
      if (allowed.includes('sel')) scope = hasSel() ? 'sel' : allowed.find(s => s !== 'sel');
      draw(kind);
      pop.hidden = false;
      const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
      pop.style.left = Math.max(0, Math.min(r.left - rr.left, rr.width - pop.offsetWidth)) + 'px';
      pop.style.top = (r.bottom - rr.top + 6) + 'px';
    }

    root.addEventListener('mousedown', e => { if (e.target.closest('button[data-sb]')) e.preventDefault(); });
    root.addEventListener('click', e => {
      const btn = e.target.closest('button[data-sb]');
      if (!btn) return;
      const k = btn.dataset.sb;
      if (!pop.hidden && pop.dataset.for === k) return close();
      open(btn, k);
    });
    pop.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // seleksi editor tetap
    pop.addEventListener('click', e => {
      const sc = e.target.closest('[data-scope]');
      if (sc) { scope = sc.dataset.scope; return draw(pop.dataset.for); }
      if (e.target.closest('[data-reset-spacing]')) return apply({ line: '', before: '', after: '' });
      const set = e.target.closest('[data-set]');
      if (set) {
        const k = set.dataset.set, v = set.dataset.v;
        apply({ [k]: v === '' ? '' : (k === 'color' || k === 'font' ? v : Number(v)) });
      }
    });
    pop.addEventListener('change', e => {
      const k = e.target.dataset.input; if (!k) return;
      const v = e.target.value;
      if (k === 'color') return apply({ color: v });
      if (v === '') return apply({ [k]: '' });
      const n = Number(v);
      if (k === 'size' && (n < 6 || n > 72)) return toast('Ukuran 6–72 pt');
      if ((k === 'before' || k === 'after') && (n < 0 || n > 72)) return toast('Spasi 0–72 pt');
      apply({ [k]: n });
    });
    return { close };
  }
  return { attach };
})();
