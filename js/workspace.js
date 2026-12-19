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
    const text = doc.body || '';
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
    const t = doc.ttd || {};
    e.jabatan.value = t.jabatan || ''; e.nama.value = t.nama || ''; e.nip.value = t.nip || '';
    e.tembusan.value = doc.tembusan || '';
    e.showKop.checked = doc.showKop !== false;
    document.querySelectorAll('[data-layout]').forEach(g => { g.hidden = g.dataset.layout !== (doc.layout || 'surat'); });
    $('#typeChip').textContent = doc.typeLabel || '';
    $('#babLabel').textContent = 'ISI ' + (doc.typeLabel || 'SURAT').toUpperCase();
    renderSigners(); renderNomorHint();
  }
  function renderSigners() {
    const list = Store.getSettings().signers;
    const t = doc.ttd || {};
    const cur = list.findIndex(s => s.nama === t.nama && s.jabatan === t.jabatan);
    $('#mSigner').innerHTML = list.map((s, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${escapeHtml(s.jabatan || s.nama)}${s.nama && s.jabatan ? ' · ' + escapeHtml(s.nama) : ''}</option>`).join('')
      + `<option value="" ${cur < 0 ? 'selected' : ''}>Lainnya (isi sendiri)</option>`;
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

  mf.addEventListener('input', e => {
    const el = e.target, k = el.name, v = el.value;
    if (!k) return;
    doc.ttd = doc.ttd || {};
    if (k === 'perihal' || k === 'perihal2') {
      // nama di daftar ikut perihal selama belum diubah sendiri
      if (!doc.title || doc.title === doc.perihal) { doc.title = v; $('#docTitle').value = v; }
      doc.perihal = v;
      mf.elements[k === 'perihal' ? 'perihal2' : 'perihal'].value = v;
    } else if (['jabatan', 'nama', 'nip'].includes(k)) {
      doc.ttd[k] = v; renderSigners();
    } else if (k === 'showKop') doc.showKop = el.checked;
    else if (k === 'nomor') { doc.nomor = v.trim(); renderNomorHint(); }
    else doc[k] = v;
    if (k === 'tanggal') renderNomorHint();
    markDirty(); schedulePreview();
  });
  mf.addEventListener('change', e => { if (e.target.name === 'showKop') { doc.showKop = e.target.checked; markDirty(); schedulePreview(); } });
  mf.addEventListener('submit', e => e.preventDefault());
  $('#mSigner').onchange = e => {
    const s = Store.getSettings().signers[e.target.value];
    if (!s) { mf.elements.jabatan.focus(); return; }
    doc.ttd = { jabatan: s.jabatan, nama: s.nama, nip: s.nip };
    mf.elements.jabatan.value = s.jabatan; mf.elements.nama.value = s.nama; mf.elements.nip.value = s.nip;
    markDirty(); schedulePreview();
  };

  $('#btnNomor').onclick = async () => {
    if (!doc.tanggal) return toast('Isi tanggal surat dulu');
    if (doc.nomor && !(await askConfirm(`Surat ini sudah bernomor ${doc.nomor}. Ambil nomor baru? Nomor lama tidak dipakai lagi.`, 'Ambil nomor baru'))) return;
    const btn = $('#btnNomor');
    btn.disabled = true;
    try {
      const urut = await Store.nextNumber(doc.kode || 'UM', doc.tanggal.slice(0, 4));
      doc.nomor = Store.formatNomor(doc, urut);
      mf.elements.nomor.value = doc.nomor;
      saveNow(); renderNomorHint(); renderPreview(); renderChecklist();
      toast('Nomor surat: ' + doc.nomor);
    } catch (err) { toast('Gagal mengambil nomor: ' + err.message); }
    btn.disabled = false;
  };

  // ---------- Editor ----------
  editor.addEventListener('input', () => {
    doc.body = editor.value;
    markDirty(); updateCounts(); schedulePreview();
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
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); toast('Surat tersimpan'); }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFocus(); }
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

  const PAGE_H = 297 * 3.7795;
  function renderPreview() {
    const pane = $('#previewPane');
    if (getComputedStyle(pane).display === 'none') return;
    $('#preview').innerHTML = Formatter.render(doc);
    fitPreview();
    // perkiraan jumlah halaman
    const page = $('#preview .f-page');
    const n = page ? Math.max(1, Math.ceil((page.scrollHeight - 2) / PAGE_H)) : 1;
    $('#pageEst').textContent = n > 1 ? `± ${n} halaman` : '1 halaman';
    $('#pageEst').classList.toggle('warn', n > 1);
    page && page.classList.toggle('multi', n > 1);
  }
  let currentScale = 1;
  function fitPreview() {
    const pane = $('#previewPane'), box = $('#preview');
    const pageW = 210 * 3.7795 + 4;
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
  function exportWord() {
    const css = Formatter.wordCss(Store.formatOf(doc));
    const parts = [];
    let n = 0;
    // gambar (isi surat dan logo kop) jadi lampiran MHTML agar terbuka di Word
    const body = Formatter.render(doc, { plain: true }).replace(
      /<img class="(f-img|l-kop-img)" src="data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)"( data-img="([^"]+)")?([^>]*)>/g,
      (all, cls, ext, b64, _d, id, rest) => {
        let w, h;
        if (cls === 'l-kop-img') { w = 87; h = 0; }
        else {
          const im = (doc.images || {})[id] || {};
          w = Math.min(500, im.w || 500); h = im.w ? Math.round(im.h * w / im.w) : 0;
          if (h > 450) { w = Math.round(w * 450 / h); h = 450; }
        }
        const e = ext === 'jpeg' ? 'jpg' : ext;
        const loc = `file:///C:/ruangtulis/gambar${++n}.${e}`;
        parts.push({ loc, type: 'image/' + (e === 'jpg' ? 'jpeg' : e), b64 });
        return `<img class="${cls}" src="${loc}" width="${w}"${h ? ` height="${h}"` : ''}${rest}>`;
      });
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${escapeHtml(doc.perihal || doc.title)}</title>
      <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
      <style>${css}</style></head><body><div class="Section1">${body}</div></body></html>`;
    if (!parts.length) {
      download(new Blob(['\ufeff', html], { type: 'application/msword' }), fileName('doc'));
      return toast('File Word diunduh');
    }
    const wrap76 = t => t.replace(/.{1,76}/g, '$&\r\n');
    const utf8b64 = str => {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
      return btoa(bin);
    };
    const B = '----=_RuangTulis_' + Date.now().toString(36);
    let mht = `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n`;
    mht += `--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/ruangtulis/surat.htm\r\n\r\n${wrap76(utf8b64(html))}\r\n`;
    parts.forEach(pt => {
      mht += `--${B}\r\nContent-Type: ${pt.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${pt.loc}\r\n\r\n${wrap76(pt.b64)}\r\n`;
    });
    mht += `--${B}--\r\n`;
    download(new Blob([mht], { type: 'application/msword' }), fileName('doc'));
    toast(`File Word diunduh (dengan ${parts.length} gambar)`);
  }
  function exportPdf() {
    const mode = localStorage.getItem('ruangtulis.mode') || 'split';
    $('#wsBody').classList.remove('mode-write');
    $('#preview').innerHTML = Formatter.render(doc, { plain: true });
    setTimeout(() => { window.print(); setMode(mode); }, 100);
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
  editor.value = doc.body || '';
  updateCounts(); renderChecklist(); renderPreview();
  editor.focus();
  void tools;
});
