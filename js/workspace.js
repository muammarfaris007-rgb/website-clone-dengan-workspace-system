Store.ready(() => {
  const $ = s => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  let doc = Store.get(params.get('id')) || Store.get(localStorage.getItem('ruangtulis.open'));
  if (doc) localStorage.setItem('ruangtulis.open', doc.id);
  if (!doc) {
    const last = Store.all()[0];
    if (last) { localStorage.setItem('ruangtulis.open', last.id); location.replace(`workspace.html?id=${last.id}`); return; }
    location.replace('index.html#baru'); return;
  }

  const editor = $('#editor');
  const mf = $('#metaForm');

  // buang gambar yang sudah tidak dipakai (surat tetap ringan)
  if (doc.images) {
    const text = (doc.body || '') + '\n' + (doc.lampiranIsi || '');
    const unused = Object.keys(doc.images).filter(id => !text.includes('| ' + id + ']') && !text.includes('|' + id + ']'));
    if (unused.length) { unused.forEach(id => delete doc.images[id]); Store.update(doc); }
  }
  let saveTimer = null, previewTimer = null;

  // ---------- Simpan ----------
  function markDirty() {
    $('#saveState').classList.add('saving');
    $('#saveState span').textContent = 'Menyimpan…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 600);
  }
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    const ok = Store.update(doc);
    if (Store.mode !== 'server') {
      if (ok === false) setSaveState('error', 'Penyimpanan browser penuh');
      else setSaveState('saved');
    }
  }
  function setSaveState(state, message) {
    const el = $('#saveState');
    el.classList.toggle('saving', state === 'saving');
    el.classList.toggle('error', state === 'error');
    el.querySelector('span').textContent = state === 'saving' ? 'Menyimpan…'
      : state === 'error' ? (Store.mode === 'server' ? 'Gagal tersimpan, mencoba lagi…' : 'Penyimpanan browser penuh: kurangi gambar atau pakai server') : (Store.mode === 'server' ? 'Tersimpan di server' : 'Tersimpan');
    el.title = message || '';
  }
  let retryTimer = null;
  window.addEventListener('store:sync', e => {
    if (e.detail.state === 'saved' && (saveTimer || Store.hasUnsaved())) return;
    setSaveState(e.detail.state, e.detail.message);
    clearTimeout(retryTimer);
    if (e.detail.state === 'error') retryTimer = setTimeout(() => Store.update(doc), 5000);
  });
  const saveOnLeave = () => { if (saveTimer) saveNow(); if (Store.mode === 'server') Store.flush(); };
  window.addEventListener('beforeunload', saveOnLeave);
  window.addEventListener('pagehide', saveOnLeave);

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(() => { renderPreview(); renderChecklist(); }, 250); }

  // ---------- Panel kelengkapan surat ----------
  function fillMeta() {
    const e = mf.elements;
    e.nomor.value = doc.nomor || '';
    e.tempat.value = doc.tempat || '';
    e.tanggal.value = doc.tanggal || '';
    e.sifat.value = doc.sifat || 'Biasa';
    e.lampiran.value = doc.lampiran || '';
    e.perihal.value = doc.perihal || '';
    e.perihal2.value = doc.perihal || '';
    e.kepada.value = doc.kepada || '';
    e.judul.value = doc.judul || '';
    e.tujuan.value = doc.tujuan === 'internal' ? 'internal' : 'eksternal';
    e.useTentang.checked = !!doc.useTentang;
    e.authority.value = (doc.authority || []).map(r => r.text).join('\n');
    e.signCount.value = Number(doc.signCount) === 2 ? '2' : '1';
    e.jabatanPos.value = doc.jabatanPos === 'bawah' ? 'bawah' : 'atas';
    const t = doc.ttd || {}, t2 = doc.ttd2 || {};
    e.jabatan.value = t.jabatan || ''; e.nama.value = t.nama || ''; e.nip.value = t.nip || '';
    e.jabatan2.value = t2.jabatan || ''; e.nama2.value = t2.nama || ''; e.nip2.value = t2.nip || '';
    e.tembusan.value = doc.tembusan || '';
    e.showKop.checked = doc.showKop !== false;
    document.querySelectorAll('[data-layout]').forEach(g => { g.hidden = g.dataset.layout !== (doc.layout || 'surat'); });
    $('#typeChip').textContent = doc.typeLabel || '';
    $('#babLabel').textContent = 'ISI ' + (doc.typeLabel || 'SURAT').toUpperCase();
    syncPanel(); renderSigners(); renderNomorHint();
    requestAnimationFrame(fitAreas);
  }
  function syncPanel() {
    const N = Store.getSettings().numbering;
    const sel = mf.elements.tujuan;
    sel.options[0].textContent = `Internal (${N.internal || 'A'})`;
    sel.options[1].textContent = `Eksternal (${N.external || 'B'})`;
    $('#lblPerihal2').textContent = doc.useTentang ? 'Tentang (pokok keputusan, dicetak)' : 'Perihal (untuk daftar, tidak dicetak)';
    const two = Number(doc.signCount) === 2;
    $('[data-signer="2"]').hidden = !two;
    $('#signerTitle1').textContent = two ? 'Penanda tangan pertama (kiri)' : 'Penanda tangan';
    if (typeof renderMarks === 'function') renderMarks();
  }
  const signerLabel = s => `${escapeHtml(s.nama || s.jabatan)}${s.nama && s.jabatan ? ' · ' + escapeHtml(s.jabatan.replace(/\n/g, ' ')) : ''}`;
  function renderSigners() {
    const list = Store.getSettings().signers;
    document.querySelectorAll('.signer-pick').forEach(sel => {
      const t = (sel.dataset.pick === '2' ? doc.ttd2 : doc.ttd) || {};
      const cur = list.findIndex(s => s.nama === t.nama && s.jabatan === t.jabatan);
      sel.innerHTML = list.map((s, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${signerLabel(s)}</option>`).join('')
        + `<option value="" ${cur < 0 ? 'selected' : ''}>Lainnya (isi sendiri)</option>`;
    });
  }
  function renderNomorHint() {
    const sample = Store.formatNomor(doc, 'urut').replace('urut', '…');
    $('#nomorHint').innerHTML = doc.nomor
      ? 'Surat sudah bernomor.'
      : `Contoh: <code>${escapeHtml(sample)}</code>`;
    $('#btnNomor').textContent = doc.nomor ? 'Nomor baru' : 'Ambil nomor';
    $('#btnNomor').classList.toggle('btn-primary', !doc.nomor);
  }
  function renderChecklist() {
    const items = Store.checklist(doc);
    $('#checklist').innerHTML = items.map(i => `<li class="${i.ok ? 'ok' : ''}">${i.ok ? '✓' : '○'} ${escapeHtml(i.label)}</li>`).join('');
  }

  // baris pihak berwenang: teks dari kotak isian, gaya (huruf, ukuran, warna) dari jenis surat
  function setAuthority(text) {
    const old = doc.authority || [];
    const tplRows = (Store.templates().find(t => t.key === doc.type) || {}).authority || [];
    const fallback = old[old.length - 1] || tplRows[tplRows.length - 1] || { font: '', size: Store.formatOf(doc).size, color: '#000000', bold: true };
    doc.authority = text.split('\n').map((line, i) => ({ ...(old[i] || tplRows[i] || fallback), text: line.trim() })).filter(r => r.text);
  }

  mf.addEventListener('input', e => {
    const el = e.target, k = el.name, v = el.value;
    if (!k) return;
    doc.ttd = doc.ttd || {}; doc.ttd2 = doc.ttd2 || {};
    if (k === 'perihal' || k === 'perihal2') {
      // nama di daftar ikut perihal selama belum diubah sendiri
      if (!doc.title || doc.title === doc.perihal) { doc.title = v.replace(/\n/g, ' '); $('#docTitle').value = doc.title; }
      doc.perihal = v;
      mf.elements[k === 'perihal' ? 'perihal2' : 'perihal'].value = v;
    } else if (['jabatan', 'nama', 'nip'].includes(k)) {
      doc.ttd[k] = v; renderSigners();
    } else if (['jabatan2', 'nama2', 'nip2'].includes(k)) {
      doc.ttd2[k.slice(0, -1)] = v; renderSigners();
    } else if (k === 'showKop' || k === 'useTentang') { doc[k] = el.checked; syncPanel(); }
    else if (k === 'authority') setAuthority(v);
    else if (k === 'signCount') { doc.signCount = Number(v); syncPanel(); }
    else if (k === 'nomor') { doc.nomor = v.trim(); renderNomorHint(); }
    else doc[k] = v;
    if (k === 'tanggal' || k === 'tujuan') renderNomorHint();
    markDirty(); schedulePreview();
  });
  mf.addEventListener('change', e => {
    const el = e.target;
    if (el.type === 'checkbox') { doc[el.name] = el.checked; syncPanel(); markDirty(); schedulePreview(); }
  });
  mf.addEventListener('submit', e => e.preventDefault());
  // kotak isian panel menyesuaikan isinya (browser lama tanpa field-sizing)
  const autoSize = !(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
  function fitAreas() {
    if (!autoSize) return;
    mf.querySelectorAll('textarea').forEach(t => { if (!t.offsetParent) return; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 230) + 'px'; });
  }
  mf.addEventListener('input', e => { if (autoSize && e.target.tagName === 'TEXTAREA') fitAreas(); });
  document.querySelectorAll('.signer-pick').forEach(sel => sel.addEventListener('change', e => {
    e.stopPropagation();
    const n = sel.dataset.pick === '2' ? '2' : '';
    const s = Store.getSettings().signers[sel.value];
    if (!s) { mf.elements['nama' + n].focus(); return; }
    doc[n ? 'ttd2' : 'ttd'] = { jabatan: s.jabatan, nama: s.nama, nip: s.nip, img: s.img || '' };
    renderMarks();
    mf.elements['jabatan' + n].value = s.jabatan; mf.elements['nama' + n].value = s.nama; mf.elements['nip' + n].value = s.nip;
    markDirty(); schedulePreview();
  }));

  $('#btnNomor').onclick = async () => {
    if (!doc.tanggal) return toast('Isi tanggal surat dulu');
    if (doc.nomor && !(await askConfirm(`Surat ini sudah bernomor ${doc.nomor}. Ambil nomor baru? Nomor lama tidak dipakai lagi.`, 'Ambil nomor baru'))) return;
    const btn = $('#btnNomor');
    btn.disabled = true;
    try {
      const urut = await Store.nextNumber(doc.kode || 'UM', Store.counterYear(doc));
      doc.nomor = Store.formatNomor(doc, urut);
      mf.elements.nomor.value = doc.nomor;
      saveNow(); renderNomorHint(); renderPreview(); renderChecklist();
      toast('Nomor surat: ' + doc.nomor);
    } catch (err) { toast('Gagal mengambil nomor: ' + err.message); }
    btn.disabled = false;
  };

  // ---------- Editor: isi surat atau lampiran ----------
  let src = 'body';
  const srcKey = () => src === 'lampiran' ? 'lampiranIsi' : 'body';
  editor.addEventListener('input', () => {
    doc[srcKey()] = editor.value;
    markDirty(); updateCounts(); schedulePreview();
  });
  function setSource(next, focus = true) {
    src = next === 'lampiran' && doc.lampiranOn ? 'lampiran' : 'body';
    editor.value = doc[srcKey()] || '';
    editor.placeholder = src === 'lampiran' ? editor.dataset.phLamp : editor.dataset.phBody;
    document.querySelectorAll('#srcTabs [data-src]').forEach(b => { b.classList.toggle('on', b.dataset.src === src); b.setAttribute('aria-selected', b.dataset.src === src); });
    $('#srcLampTab').hidden = !doc.lampiranOn;
    $('#lampOff').hidden = !doc.lampiranOn;
    $('#lampAdd').hidden = !!doc.lampiranOn;
    $('#babLabel').textContent = src === 'lampiran' ? 'LAMPIRAN ' + (doc.typeLabel || 'SURAT').toUpperCase() : 'ISI ' + (doc.typeLabel || 'SURAT').toUpperCase();
    editor.scrollTop = 0;
    if (focus) editor.focus();
  }
  editor.dataset.phBody = editor.placeholder;
  editor.dataset.phLamp = 'Tulis isi lampiran di sini: daftar nama, tabel, rincian, dan sebagainya.\nKepala lampiran (Nomor, Tanggal, Perihal) disusun otomatis di halaman baru.';
  $('#srcTabs').addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (b) setSource(b.dataset.src); });
  function setLampiran(on) {
    doc.lampiranOn = on;
    // kolom "Lampiran" pada surat ikut terisi bila masih kosong
    if (doc.lampiranOn && (!doc.lampiran || doc.lampiran.trim() === '-')) { doc.lampiran = '1 (satu) berkas'; mf.elements.lampiran.value = doc.lampiran; }
    if (!doc.lampiranOn && doc.lampiran === '1 (satu) berkas') { doc.lampiran = '-'; mf.elements.lampiran.value = '-'; }
    setSource(doc.lampiranOn ? 'lampiran' : 'body');
    toast(doc.lampiranOn ? 'Lampiran aktif: halaman lampiran ditambahkan' : 'Lampiran dinonaktifkan (isinya tetap tersimpan)');
    markDirty(); renderPreview(); renderChecklist();
  }
  $('#lampAdd').addEventListener('click', () => setLampiran(true));
  $('#lampOff').addEventListener('click', async () => {
    if (String(doc.lampiranIsi || '').trim() && !(await askConfirm('Nonaktifkan lampiran? Halaman lampiran tidak dicetak, tetapi isinya tetap tersimpan dan bisa diaktifkan lagi.', 'Nonaktifkan'))) return;
    setLampiran(false);
  });
  $('#docTitle').addEventListener('input', e => {
    doc.title = e.target.value; markDirty();
    document.title = (doc.title || 'Workspace') + ' · Ruang Tulis';
  });

  function updateCounts() {
    const t = Store.countWords(doc);
    $('#wcDoc').textContent = `${t.toLocaleString('id-ID')} kata`;
  }

  const tools = Toolbar.attach({
    editor, root: $('#toolbar'), getDoc: () => doc, toast,
    defaultAlign: () => Store.formatOf(doc).align,
  });
  // gaya huruf, warna, ukuran, spasi: isi surat (atau teks terpilih) dan kelengkapan surat
  const setStyle = st => { doc.style = st; markDirty(); schedulePreview(); };
  StyleBar.attach({ root: $('#sbIsi'), scopes: ['sel', 'isi'], getDoc: () => doc, onChange: setStyle, editor, insertText: tools.insertText, toast });
  StyleBar.attach({ root: $('#sbKel'), scopes: ['kel'], getDoc: () => doc, onChange: setStyle, toast });

  editor.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const s = editor.selectionStart, v = editor.value;
      const line = v.slice(v.lastIndexOf('\n', s - 1) + 1, s);
      let m;
      if ((m = line.match(/^(\s*)([-*•])\s+(.*)$/)) || (m = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/))) {
        e.preventDefault();
        if (!m[3].trim()) editor.setRangeText('', s - line.length, s, 'end');
        else {
          const marker = /\d/.test(m[2]) ? `${Number(m[2]) + 1}. ` : `${m[2]} `;
          editor.setRangeText('\n' + m[1] + marker, s, editor.selectionEnd, 'end');
        }
        editor.dispatchEvent(new Event('input'));
      }
    }
  });

  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
    if (mod && !e.shiftKey && !e.altKey && k === 's') { e.preventDefault(); saveNow(); toast('Surat tersimpan'); }
    else if (mod && !e.shiftKey && !e.altKey && k === 'p') { e.preventDefault(); saveNow(); exportPdf(); }
    else if (mod && e.shiftKey && (k === 'f' || e.code === 'KeyF')) { e.preventDefault(); toggleFocus(); }
    else if (mod && e.altKey && (k === 'l' || e.code === 'KeyL') && doc.lampiranOn) { e.preventDefault(); setSource(src === 'lampiran' ? 'body' : 'lampiran'); }
    if (e.key === 'Escape') {
      if ($('#fmtModal').classList.contains('open')) closeFmt(false);
      document.querySelectorAll('.modal-back.open').forEach(m => m.classList.remove('open'));
      if ($('#wsBody').classList.contains('focus')) toggleFocus(false);
      $('#exportMenu').style.display = 'none';
    }
  });

  // ---------- Pratinjau ----------
  function applyFormat(f = Store.formatOf(doc)) {
    const box = $('#preview');
    Object.entries(Formatter.cssVars(f)).forEach(([k, v]) => box.style.setProperty(k, v));
    let st = document.getElementById('fmtPrint');
    if (!st) { st = document.createElement('style'); st.id = 'fmtPrint'; document.head.appendChild(st); }
    st.textContent = Formatter.printCss(f);
  }

  const MM = 3.7795;
  // ukuran kop (tinggi + jarak ke isi), skala 1. Kop ikut diulang di halaman 2 dst. tanpa Bismillah.
  function kopMetrics(page, scale) {
    const block = page.querySelector(':scope > .l-kop-block');
    if (!block) return { h: 0, gap: 0 };
    const b = block.getBoundingClientRect();
    const next = block.nextElementSibling;
    const h = b.height / scale;
    if (block.classList.contains('l-kop-ghost')) {
      const g = parseFloat(getComputedStyle(block).marginBottom) || 0;
      return { h, gap: g };
    }
    const gap = next ? Math.max(0, next.getBoundingClientRect().top - b.bottom) / scale : 0;
    return { h, gap };
  }
  // jumlah halaman dan letak batas halaman. Halaman 1 memuat kop + isi setinggi area tulis;
  // halaman berikutnya memuat area tulis dikurangi tinggi kop yang diulang.
  function pagesOf(page, K) {
    const scale = currentScale || 1;
    const cs = getComputedStyle(page);
    const mt = parseFloat(cs.paddingTop) || 0, mb = parseFloat(cs.paddingBottom) || 0;
    const H = (parseFloat(cs.minHeight) || 297 * MM) - mt - mb;   // min-height = tinggi kertas
    const top = page.getBoundingClientRect().top;
    const bottom = Math.max(top, ...[...page.children].filter(c => !c.classList.contains('pg-mark')).map(c => c.getBoundingClientRect().bottom));
    const used = (bottom - top) / scale - mt;
    const step = Math.max(H * 0.3, H - K);
    const n = used <= H + 0.5 ? 1 : 1 + Math.ceil((used - H - 0.5) / step);
    return { n, mt, H, step };
  }
  function renderPreview() {
    const pane = $('#previewPane');
    if (getComputedStyle(pane).display === 'none') return;
    const box = $('#preview');
    box.innerHTML = Formatter.render(doc);
    fitPreview();
    let total = 0, no = 0;
    const main = box.querySelector('.f-page');
    const km = main ? kopMetrics(main, currentScale || 1) : { h: 0, gap: 0 };
    box.style.setProperty('--kop-gap', km.gap + 'px');
    const K = km.h ? km.h + km.gap : 0;
    box.querySelectorAll('.f-page').forEach(page => {
      const cs = getComputedStyle(page);
      const { n, mt, H, step } = pagesOf(page, K);
      total += n; no += 1;
      for (let j = 0; j < n - 1; j++) {
        no += 1;
        const mk = document.createElement('div');
        mk.className = 'pg-mark';
        mk.style.top = (mt + H + j * step) + 'px';
        mk.style.left = cs.paddingLeft; mk.style.right = cs.paddingRight;
        mk.innerHTML = `<span>Halaman ${no}${K ? ' · kop diulang' : ''}</span>`;
        page.appendChild(mk);
      }
    });
    const n = Math.max(1, total);
    $('#pageEst').textContent = n > 1 ? `± ${n} halaman` : '1 halaman';
    $('#pageEst').classList.toggle('warn', n > 1 && !doc.lampiranOn);
    box.classList.add('marks-edit');
    fitPreview();
  }
  let currentScale = 1;
  function fitPreview() {
    const pane = $('#previewPane'), box = $('#preview');
    const pg = box.querySelector('.f-page');
    const pageW = (pg ? pg.offsetWidth : Formatter.paperOf(Store.formatOf(doc)).w * 10 * 3.7795) + 4;
    const avail = pane.clientWidth - 40;
    currentScale = Math.min(1, avail / pageW);
    box.style.width = pageW + 'px';
    box.style.transformOrigin = 'top left';
    box.style.marginLeft = Math.max(0, (avail - pageW * currentScale) / 2) + 'px';
    box.style.transform = `scale(${currentScale})`;
    box.style.height = '0px';
    box.style.marginBottom = (box.scrollHeight * currentScale) + 'px';
  }
  window.addEventListener('resize', () => fitPreview());

  // ---------- Lebar kolom tabel: arahkan ke garis batas kolom di pratinjau (kursor ↔) lalu seret ----------
  const previewBox = $('#preview');
  let colDrag = null;
  function columnEdge(e) {
    const cell = e.target.closest && e.target.closest('.f-table td, .f-table th');
    if (!cell) return null;
    const table = cell.closest('.f-table');
    const r = cell.getBoundingClientRect();
    let idx = null;
    if (Math.abs(e.clientX - r.right) <= 5) idx = cell.cellIndex;
    else if (Math.abs(e.clientX - r.left) <= 5 && cell.cellIndex > 0) idx = cell.cellIndex - 1;
    if (idx == null || idx >= Number(table.dataset.cols) - 1) return null;
    return { table, idx };
  }
  previewBox.addEventListener('mousemove', e => {
    if (!colDrag) previewBox.style.cursor = columnEdge(e) ? 'col-resize' : '';
  });
  previewBox.addEventListener('mousedown', e => {
    const hit = columnEdge(e); if (!hit) return;
    e.preventDefault();
    const { table, idx } = hit;
    const owner = (table.closest('[data-src]') || {}).dataset;
    if (owner && owner.src && owner.src !== src) setSource(owner.src, false);
    const C = Number(table.dataset.cols);
    const row = [...table.rows].find(r => r.cells.length === C) || table.rows[0];
    const tw = table.getBoundingClientRect().width;
    const widths = [...row.cells].map(c => c.getBoundingClientRect().width / tw * 100);
    let cg = table.querySelector('colgroup');
    if (!cg) { cg = document.createElement('colgroup'); widths.forEach(() => cg.appendChild(document.createElement('col'))); table.prepend(cg); }
    table.style.tableLayout = 'fixed';
    [...cg.children].forEach((c, i) => { c.style.width = widths[i] + '%'; });
    colDrag = { idx, widths, startX: e.clientX, tw, cg, line: Number(table.dataset.line) };
    document.body.classList.add('col-resizing');
  });
  window.addEventListener('mousemove', e => {
    if (!colDrag) return;
    const d = colDrag, a = d.widths[d.idx], b = d.widths[d.idx + 1];
    const na = Math.max(4, Math.min(a + b - 4, a + (e.clientX - d.startX) / d.tw * 100));
    d.cur = d.widths.slice(); d.cur[d.idx] = na; d.cur[d.idx + 1] = a + b - na;
    [...d.cg.children].forEach((c, i) => { c.style.width = d.cur[i] + '%'; });
  });
  window.addEventListener('mouseup', () => {
    if (!colDrag) return;
    const d = colDrag; colDrag = null;
    document.body.classList.remove('col-resizing');
    if (!d.cur) return;
    const r = d.cur.map(w => Math.max(1, Math.round(w)));
    r[r.length - 1] += 100 - r.reduce((x, y) => x + y, 0);
    tools.setTagOpts(d.line, { lebar: r.join(',') });
    toast('Lebar kolom: ' + r.join('% · ') + '%');
  });

  // ---------- Tanda tangan & stempel: bubuhkan, lalu seret di pratinjau ----------
  const MARK_NAMES = { sig1: 'Tanda tangan', sig2: 'Tanda tangan kedua', stamp: 'Stempel' };
  const markSrc = k => k === 'stamp' ? doc.stampImg : ((k === 'sig1' ? doc.ttd : doc.ttd2) || {}).img;
  function settingsImg(k) {
    const S = Store.getSettings();
    if (k === 'stamp') return (S.kop || {}).stempel || '';
    const t = (k === 'sig1' ? doc.ttd : doc.ttd2) || {};
    const s = S.signers.find(x => x.nama === t.nama && x.jabatan === t.jabatan);
    return (s && s.img) || '';
  }
  function setMarkImg(k, url) {
    if (k === 'stamp') doc.stampImg = url;
    else { const key = k === 'sig1' ? 'ttd' : 'ttd2'; doc[key] = { ...(doc[key] || {}), img: url }; }
  }
  function renderMarks() {
    const two = Number(doc.signCount) === 2;
    document.querySelectorAll('[data-mk]').forEach(row => {
      const k = row.dataset.mk, m = Formatter.markOf(doc, k);
      row.hidden = k === 'sig2' && !two;
      const has = !!(markSrc(k) || settingsImg(k));
      const cb = row.querySelector('input[type=checkbox]');
      cb.checked = m.on && has; cb.disabled = !has;
      row.querySelector('[data-mk-state]').textContent = markSrc(k) ? 'gambar surat ini' : settingsImg(k) ? 'dari admin' : 'belum ada gambar';
      row.querySelector('[data-mark-up]').textContent = markSrc(k) ? 'Ganti' : 'Unggah';
    });
    $('#sigTitle1').textContent = two ? 'Tanda tangan pertama (kiri)' : 'Tanda tangan';
  }
  function setMark(k, patch) {
    doc.marks = doc.marks || {};
    doc.marks[k] = { ...Formatter.markOf(doc, k), ...(doc.marks[k] || {}), ...patch };
  }
  $('#marksGroup').addEventListener('change', e => {
    const k = e.target.dataset.markOn; if (!k) return;
    e.stopPropagation();
    if (e.target.checked && !markSrc(k) && settingsImg(k)) setMarkImg(k, settingsImg(k));
    setMark(k, { on: e.target.checked });
    renderMarks(); markDirty(); renderPreview();
    if (e.target.checked) toast(`${MARK_NAMES[k]} dibubuhkan. Seret di pratinjau untuk memindahkan, tarik sudut kanan bawah untuk ukuran.`);
  });
  let upKey = null;
  $('#marksGroup').addEventListener('click', e => {
    const up = e.target.closest('[data-mark-up]');
    if (up) { upKey = up.dataset.markUp; $('#markFile').value = ''; $('#markFile').click(); return; }
    const rs = e.target.closest('[data-mark-reset]');
    if (rs) {
      Object.keys(MARK_NAMES).forEach(k => { const on = Formatter.markOf(doc, k).on; doc.marks = doc.marks || {}; doc.marks[k] = { ...Formatter.MARK_DEF[k], on }; });
      markDirty(); renderPreview(); toast('Posisi tanda tangan dan stempel dikembalikan');
    }
  });
  // gambar diperkecil (maks. 900 px) dan tetap PNG supaya latar transparan terjaga
  function shrinkImage(file) {
    return new Promise((res, rej) => {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return rej(new Error('Pakai gambar PNG atau JPG'));
      const r = new FileReader();
      r.onerror = () => rej(new Error('Gambar tidak bisa dibaca'));
      r.onload = () => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, 900 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0, c.width, c.height);
          // pindaian berlatar putih: latar putih dibuat transparan agar tidak menutupi teks (juga di Word)
          const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
          let opaque = true;
          for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { opaque = false; break; }
          if (opaque) {
            for (let i = 0; i < d.length; i += 4) {
              const lo = Math.min(d[i], d[i + 1], d[i + 2]);
              if (lo > 235) d[i + 3] = 0;
              else if (lo > 200) d[i + 3] = Math.round(255 * (235 - lo) / 35);
            }
            g.putImageData(px, 0, 0);
          }
          res(c.toDataURL('image/png'));
        };
        img.onerror = () => rej(new Error('Gambar tidak bisa dibaca'));
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }
  $('#markFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f || !upKey) return;
    try {
      setMarkImg(upKey, await shrinkImage(f));
      setMark(upKey, { on: true });
      renderMarks(); markDirty(); renderPreview();
      toast(`${MARK_NAMES[upKey]} dipasang. Seret di pratinjau untuk menempatkannya.`);
    } catch (err) { toast(err.message); }
  });

  // seret = pindah; sudut kanan bawah = ubah ukuran (rasio tetap)
  let markDrag = null;
  const nearCorner = (img, e) => { const r = img.getBoundingClientRect(); return e.clientX > r.right - 14 && e.clientY > r.bottom - 14; };
  previewBox.addEventListener('mousemove', e => {
    if (markDrag || colDrag) return;
    const img = e.target.closest && e.target.closest('.l-mark');
    if (img) img.style.cursor = nearCorner(img, e) ? 'nwse-resize' : 'move';
  });
  previewBox.addEventListener('mousedown', e => {
    const img = e.target.closest && e.target.closest('.l-mark'); if (!img) return;
    e.preventDefault();
    const k = img.dataset.mark, m = Formatter.markOf(doc, k);
    markDrag = { k, img, m, x0: e.clientX, y0: e.clientY, resize: nearCorner(img, e), cur: { ...m } };
    img.classList.add('dragging');
  });
  window.addEventListener('mousemove', e => {
    if (!markDrag) return;
    const d = markDrag, px = 37.795 * currentScale;
    const dx = (e.clientX - d.x0) / px, dy = (e.clientY - d.y0) / px;
    const r3 = v => Math.round(v * 100) / 100;
    if (d.resize) { d.cur.w = r3(Math.max(0.8, Math.min(12, d.m.w + dx))); d.img.style.width = d.cur.w + 'cm'; }
    else { d.cur.x = r3(d.m.x + dx); d.cur.y = r3(d.m.y + dy); d.img.style.left = d.cur.x + 'cm'; d.img.style.top = d.cur.y + 'cm'; }
  });
  window.addEventListener('mouseup', () => {
    if (!markDrag) return;
    const d = markDrag; markDrag = null;
    d.img.classList.remove('dragging');
    setMark(d.k, { x: d.cur.x, y: d.cur.y, w: d.cur.w });
    markDirty(); renderPreview();
  });

  // ---------- Mode tampilan ----------
  function setMode(mode) {
    const body = $('#wsBody');
    body.classList.remove('mode-write', 'mode-preview');
    if (mode !== 'split') body.classList.add('mode-' + mode);
    document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    localStorage.setItem('ruangtulis.mode', mode);
    renderPreview();
  }
  $('#modeSeg').onclick = e => { if (e.target.dataset.mode) setMode(e.target.dataset.mode); };

  function toggleFocus(force) {
    const body = $('#wsBody');
    const on = body.classList.toggle('focus', force);
    $('#btnFocus').classList.toggle('btn-primary', on);
    $('#btnFocus').textContent = on ? 'Keluar Fokus (Esc)' : 'Mode Fokus';
    if (on) { editor.focus(); toast('Mode fokus aktif — tekan Esc untuk keluar'); }
    else renderPreview();
  }
  $('#btnFocus').onclick = () => toggleFocus();

  // ---------- Modal ----------
  document.querySelectorAll('.modal-back').forEach(m => m.addEventListener('click', e => {
    if (e.target === m || e.target.hasAttribute('data-close')) m.classList.remove('open');
  }));
  $('#btnHelp').onclick = () => $('#helpModal').classList.add('open');

  // ---------- Pengaturan format ----------
  const fmtForm = $('#fmtForm');
  let fmtBefore = null;
  $('#fFont').innerHTML = Object.keys(Formatter.FONT_STACK).map(n => `<option>${escapeHtml(n)}</option>`).join('');

  function fillFmt(f) { Formatter.fillForm(fmtForm, f); Formatter.sample($('#fmtSample'), f); }
  function readFmt() { return Formatter.readForm(fmtForm, Store.formatOf(doc)); }
  function previewFmt() { const f = readFmt(); Formatter.sample($('#fmtSample'), f); applyFormat(f); renderPreview(); }

  $('#btnFormat').onclick = () => {
    const st = Store.getSettings();
    const locked = !!st.lockFormat;
    const def = st.formats.find(f => f.id === st.defaultFormatId);
    $('#fmtPresets').innerHTML = locked ? '' : st.formats.map((p, i) =>
      `<button type="button" data-preset="${i}" title="${escapeHtml(Formatter.describe(p))}">${escapeHtml(p.name)}${p.id === st.defaultFormatId ? ' (standar)' : ''}</button>`).join('');
    $('#fmtLockNote').hidden = !locked;
    $('#fmtLockNote').innerHTML = locked ? `Format dikunci admin sesuai pedoman <b>${escapeHtml(def ? def.name : '')}</b>. Anda tetap bisa melihatnya, tapi tidak bisa mengubahnya.` : '';
    fmtForm.querySelectorAll('input, select').forEach(el => { el.disabled = locked; });
    $('#fmtReset').hidden = locked;
    $('#fmtSave').hidden = locked;
    $('#fmtCancel').textContent = locked ? 'Tutup' : 'Batal';
    fmtBefore = Store.formatOf(doc);
    fillFmt(fmtBefore);
    if ($('#wsBody').classList.contains('focus')) toggleFocus(false);
    if ($('#wsBody').classList.contains('mode-write')) setMode('split');
    $('#fmtModal').classList.add('open');
  };
  fmtForm.addEventListener('input', previewFmt);
  fmtForm.addEventListener('change', previewFmt);
  $('#fmtPresets').onclick = e => {
    const p = Store.getSettings().formats[e.target.dataset.preset]; if (!p) return;
    fillFmt(Store.pickFormat(p)); previewFmt();
  };
  $('#fmtReset').onclick = () => { fillFmt(Store.defaultFormat()); previewFmt(); };
  function closeFmt(keep) {
    if (!keep && fmtBefore) { applyFormat(fmtBefore); renderPreview(); }
    fmtBefore = null;
    $('#fmtModal').classList.remove('open');
  }
  $('#fmtCancel').onclick = () => closeFmt(false);
  $('#fmtModal').addEventListener('click', e => { if (e.target.id === 'fmtModal') closeFmt(false); });
  fmtForm.onsubmit = e => {
    e.preventDefault();
    if (Store.isFormatLocked()) return closeFmt(false);
    doc.format = Store.pickFormat(readFmt());
    saveNow(); applyFormat(); renderPreview();
    closeFmt(true);
    toast('Format disimpan');
  };

  window.addEventListener('storage', e => {
    if (e.key === 'ruangtulis.settings.v1' && !fmtBefore) { applyFormat(); renderPreview(); renderSigners(); }
  });

  // ---------- Ekspor ----------
  $('#btnExport').onclick = e => { e.stopPropagation(); const m = $('#exportMenu'); m.style.display = m.style.display === 'none' ? 'block' : 'none'; };
  document.addEventListener('click', () => { $('#exportMenu').style.display = 'none'; });
  $('#exportMenu').onclick = async e => {
    const t = e.target.dataset.export; if (!t) return;
    saveNow();
    const missing = Store.checklist(doc).filter(i => !i.ok).map(i => i.label);
    if (t !== 'txt' && missing.length && !(await askConfirm(`Belum lengkap: ${missing.join(', ')}. Tetap ekspor?`, 'Tetap ekspor'))) return;
    if (t === 'doc') exportWord();
    if (t === 'pdf') exportPdf();
    if (t === 'txt') exportTxt();
  };
  const fileName = ext => {
    const base = [doc.typeLabel, doc.nomor ? doc.nomor.replace(/\//g, '-') : '', doc.perihal || doc.title].filter(Boolean).join(' ');
    return (base || 'surat').replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/_+/g, '_').slice(0, 80) + '.' + ext;
  };
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function exportWord() {
    toast('Menyiapkan file Word…');
    try {
      const f = Store.formatOf(doc);
      const blob = await DocxExport.fromDoc(Formatter.render(doc, { plain: true }), Formatter.cssVars(f), f);
      download(blob, fileName('docx'));
      toast('File Word (.docx) diunduh');
    } catch (err) { console.error(err); toast('Gagal membuat file Word: ' + err.message); }
  }
  // PDF = cetak lewat browser, kertas (A4/Legal) penuh tanpa margin printer (pilih "Simpan sebagai PDF")
  let printing = false;
  function preparePrint() {
    if (printing) return;
    printing = true;
    const f = Store.formatOf(doc);
    const html = Formatter.render(doc, { plain: true });
    const box = $('#preview');
    box.innerHTML = html;
    // ukur kop di wadah tersembunyi berskala 1 (pratinjau bisa sedang disembunyikan atau diperkecil)
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = `position:absolute;left:-10000px;top:0;width:${Formatter.paperOf(f).w}cm;pointer-events:none;`;
    Object.entries(Formatter.cssVars(f)).forEach(([k, v]) => host.style.setProperty(k, v));
    host.innerHTML = html;
    document.body.appendChild(host);
    const pg = host.querySelector('.f-page');
    const km = pg ? kopMetrics(pg, 1) : { h: 0, gap: 0 };
    host.remove();
    if (km.h) {
      box.style.setProperty('--kop-h', km.h + 'px');
      box.style.setProperty('--kop-gap', km.gap + 'px');
      box.classList.add('kop-repeat');
      box.querySelectorAll('.f-page > .l-kop-block').forEach(b => { if (b.nextElementSibling) b.nextElementSibling.classList.add('kop-next'); });
    }
  }
  function afterPrint() {
    if (!printing) return;
    printing = false;
    const box = $('#preview');
    box.classList.remove('kop-repeat');
    box.style.removeProperty('--kop-h');
    renderPreview();
  }
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', afterPrint);
  function exportPdf() {
    preparePrint();
    toast(`Pilih "Simpan sebagai PDF", ukuran kertas ${Store.formatOf(doc).paper === 'Legal' ? 'Legal (22 × 36 cm)' : 'A4'}, margin "Tidak ada"`);
    setTimeout(() => { window.print(); afterPrint(); }, 60);
  }
  function exportTxt() {
    download(new Blob([Formatter.plainText(doc)], { type: 'text/plain;charset=utf-8' }), fileName('txt'));
  }

  // ---------- Mulai ----------
  $('#docTitle').value = doc.title || '';
  document.title = (doc.title || 'Surat') + ' · Ruang Tulis';
  const savedMode = localStorage.getItem('ruangtulis.mode') || (innerWidth < 1100 ? 'write' : 'split');
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === savedMode));
  if (savedMode !== 'split') $('#wsBody').classList.add('mode-' + savedMode);
  applyFormat();
  fillMeta();
  setSource('body', false);
  renderMarks();
  updateCounts(); renderChecklist(); renderPreview();
  editor.setSelectionRange(0, 0);
  editor.focus({ preventScroll: true });
  editor.scrollTop = 0;
  void tools;
});
