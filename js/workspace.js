Store.ready(() => {
  const $ = s => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  let doc = Store.get(params.get('id')) || Store.get(localStorage.getItem('ruangtulis.open'));
  if (doc) localStorage.setItem('ruangtulis.open', doc.id);
  if (!doc) {
    // tidak ada id: buka dokumen terakhir atau kembali ke dashboard untuk membuat baru
    const last = Store.all()[0];
    if (last) { localStorage.setItem('ruangtulis.open', last.id); location.replace(`workspace.html?id=${last.id}`); return; }
    location.replace('index.html#baru'); return;
  }

  const editor = $('#editor');

  // buang gambar yang sudah tidak dipakai di teks mana pun (dokumen tetap ringan)
  if (doc.images) {
    const text = doc.chapters.map(c => c.body).join('\n');
    const unused = Object.keys(doc.images).filter(id => !text.includes('| ' + id + ']') && !text.includes('|' + id + ']'));
    if (unused.length) { unused.forEach(id => delete doc.images[id]); Store.update(doc); }
  }
  let cur = Math.min(Number(localStorage.getItem('ruangtulis.cur.' + doc.id)) || 0, doc.chapters.length - 1);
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
  // mode server: status mengikuti jawaban server; bila gagal, coba simpan ulang
  let retryTimer = null;
  window.addEventListener('store:sync', e => {
    // jangan tampilkan "tersimpan" bila masih ada ketikan yang belum dikirim
    if (e.detail.state === 'saved' && (saveTimer || Store.hasUnsaved())) return;
    setSaveState(e.detail.state, e.detail.message);
    clearTimeout(retryTimer);
    if (e.detail.state === 'error') retryTimer = setTimeout(() => Store.update(doc), 5000);
  });
  // simpan perubahan terakhir lalu kirim segera ke server sebelum halaman ditutup
  const saveOnLeave = () => { if (saveTimer) saveNow(); if (Store.mode === 'server') Store.flush(); };
  window.addEventListener('beforeunload', saveOnLeave);
  window.addEventListener('pagehide', saveOnLeave);

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- Struktur / outline ----------
  function renderOutline() {
    $('#outline').innerHTML = doc.chapters.map((ch, i) => {
      const subs = i === cur ? Formatter.outline(ch) : [];
      return `<div class="ch ${i === cur ? 'active' : ''}">
        <div class="ch-head" data-ch="${i}">
          <span class="ch-num">BAB ${Formatter.ROMAN[i + 1] || i + 1}</span>
          <span class="ch-name" title="${escapeHtml(ch.title)}">${escapeHtml(ch.title || 'Tanpa judul')}</span>
          <span class="ch-actions">
            <button class="icon-btn" data-act="up" data-i="${i}" title="Naikkan">↑</button>
            <button class="icon-btn" data-act="down" data-i="${i}" title="Turunkan">↓</button>
            <button class="icon-btn" data-act="del" data-i="${i}" title="Hapus bab">✕</button>
          </span>
          <span class="ch-pct">${Store.chapterProgress(ch)}%</span>
        </div>
        ${subs.length ? `<div class="ch-subs">${subs.map(s =>
          `<button class="ch-sub ${s.level === 3 ? 'l3' : ''}" data-line="${s.line}">${i + 1}.${s.num} ${escapeHtml(s.text)}</button>`).join('')}</div>` : ''}
      </div>`;
    }).join('');
    const refs = doc.references || [];
    $('#refSummary').innerHTML = refs.length
      ? `${refs.length} sumber tersimpan.<br><a href="#" id="openRefs2" style="color:var(--brand)">Kelola referensi</a>`
      : `Belum ada sumber. <a href="#" id="openRefs2" style="color:var(--brand)">Tambah</a>`;
  }

  $('#outline').addEventListener('click', async e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      e.stopPropagation();
      const i = Number(act.dataset.i);
      if (act.dataset.act === 'del') {
        if (doc.chapters.length === 1) return toast('Minimal harus ada satu bab');
        if (!(await askConfirm(`Hapus BAB ${Formatter.ROMAN[i + 1]} "${doc.chapters[i].title}" beserta isinya?`))) return;
        doc.chapters.splice(i, 1);
        if (cur >= doc.chapters.length) cur = doc.chapters.length - 1;
      } else {
        const j = act.dataset.act === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= doc.chapters.length) return;
        [doc.chapters[i], doc.chapters[j]] = [doc.chapters[j], doc.chapters[i]];
        if (cur === i) cur = j; else if (cur === j) cur = i;
      }
      saveNow(); openChapter(cur); return;
    }
    const sub = e.target.closest('[data-line]');
    if (sub) return jumpToLine(Number(sub.dataset.line));
    const head = e.target.closest('[data-ch]');
    if (head) openChapter(Number(head.dataset.ch));
  });
  document.addEventListener('click', e => { if (e.target.id === 'openRefs2') { e.preventDefault(); openRefs(); } });

  $('#addChapter').onclick = () => {
    doc.chapters.push({ id: Store.uid(), title: 'BAB BARU', body: '' });
    saveNow(); openChapter(doc.chapters.length - 1);
    $('#chTitle').select();
  };

  function jumpToLine(line) {
    const lines = editor.value.split('\n');
    const pos = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
    editor.focus();
    editor.setSelectionRange(pos, pos + (lines[line] || '').length);
    // gulir agar baris terlihat
    const lh = parseFloat(getComputedStyle(editor).lineHeight);
    $('#editorWrap').scrollTop = Math.max(0, editor.offsetTop + line * lh - 120);
  }

  // ---------- Editor ----------
  function openChapter(i) {
    if (saveTimer) saveNow();
    cur = i;
    localStorage.setItem('ruangtulis.cur.' + doc.id, i);
    const ch = doc.chapters[i];
    $('#babLabel').textContent = 'BAB ' + (Formatter.ROMAN[i + 1] || i + 1);
    $('#chTitle').value = ch.title;
    editor.value = ch.body;
    $('#editorWrap').scrollTop = 0;
    renderOutline(); updateCounts(); renderPreview(true);
  }

  editor.addEventListener('input', () => {
    doc.chapters[cur].body = editor.value;
    markDirty(); updateCounts();
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { renderPreview(); renderOutline(); }, 250);
  });
  $('#chTitle').addEventListener('input', e => {
    doc.chapters[cur].title = e.target.value.toUpperCase();
    markDirty(); renderOutline(); schedulePreview();
  });
  $('#docTitle').addEventListener('input', e => {
    doc.title = e.target.value; markDirty(); schedulePreview();
    document.title = (doc.title || 'Workspace') + ' · Ruang Tulis';
  });
  function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(() => renderPreview(), 250); }

  function updateCounts() {
    const c = Store.wordsIn(doc.chapters[cur].body);
    const t = Store.countWords(doc);
    $('#wcChapter').textContent = `${c.toLocaleString('id-ID')} kata di bab ini`;
    $('#wcDoc').textContent = `${t.toLocaleString('id-ID')} kata total`;
    $('#readTime').textContent = `± ${Math.max(1, Math.round(t / 250 / 1.0))} halaman`;
  }

  // ---------- Toolbar format ----------
  const tools = Toolbar.attach({
    editor, root: $('#toolbar'), getDoc: () => doc, toast,
    openRefs: () => {
      toast((doc.references || []).length ? 'Klik ↵ pada sumber untuk menyisipkan sitasi' : 'Tambahkan referensi dulu');
      openRefs();
    },
    defaultAlign: () => Store.formatOf(doc).align,
  });
  function insertAtCursor(text) { tools.insertText(text); }

  editor.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      // lanjutkan daftar otomatis
      const s = editor.selectionStart, v = editor.value;
      const line = v.slice(v.lastIndexOf('\n', s - 1) + 1, s);
      let m;
      if ((m = line.match(/^(\s*)([-*•])\s+(.*)$/)) || (m = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/))) {
        e.preventDefault();
        if (!m[3].trim()) { // butir kosong: akhiri daftar
          editor.setRangeText('', s - line.length, s, 'end');
        } else {
          const marker = /\d/.test(m[2]) ? `${Number(m[2]) + 1}. ` : `${m[2]} `;
          editor.setRangeText('\n' + m[1] + marker, s, editor.selectionEnd, 'end');
        }
        editor.dispatchEvent(new Event('input'));
      }
    }
  });

  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow(); toast('Dokumen tersimpan'); }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFocus(); }
    if (e.key === 'Escape') {
      if ($('#fmtModal').classList.contains('open')) closeFmt(false);
      document.querySelectorAll('.modal-back.open').forEach(m => m.classList.remove('open'));
      if ($('#wsBody').classList.contains('focus')) toggleFocus(false);
      $('#exportMenu').style.display = 'none';
    }
  });

  // ---------- Pratinjau ----------
  // Terapkan pengaturan format ke pratinjau dan aturan cetak
  function applyFormat(f = Store.formatOf(doc)) {
    const box = $('#preview');
    Object.entries(Formatter.cssVars(f)).forEach(([k, v]) => box.style.setProperty(k, v));
    let st = document.getElementById('fmtPrint');
    if (!st) { st = document.createElement('style'); st.id = 'fmtPrint'; document.head.appendChild(st); }
    st.textContent = Formatter.printCss(f);
  }

  function renderPreview(scrollToChapter) {
    const pane = $('#previewPane');
    if (getComputedStyle(pane).display === 'none') return;
    $('#preview').innerHTML = Formatter.render(doc);
    fitPreview();
    if (scrollToChapter) {
      const el = $(`#preview [data-chapter="${cur}"]`);
      if (el) pane.scrollTop = el.offsetTop * currentScale - 10;
    }
  }
  let currentScale = 1;
  function fitPreview() {
    const pane = $('#previewPane'), box = $('#preview');
    const pageW = 210 * 3.7795 + 4; // 210mm dalam px
    currentScale = Math.min(1, (pane.clientWidth - 40) / pageW);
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
    renderPreview(true);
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

  function renderRefs() {
    const refs = doc.references || [];
    $('#refList').innerHTML = refs.length ? refs.map((r, i) => `<div class="ref-item"><div class="grow">
        <span class="k">[@${escapeHtml(r.key)}]</span> <b style="font-size:13px">${escapeHtml(Formatter.citeLabel(r))}</b>
        <p>${escapeHtml(r.title)}${r.publisher ? '. ' + escapeHtml(r.publisher) : ''}</p></div>
        <button class="icon-btn" data-cite="${escapeHtml(r.key)}" title="Sisipkan sitasi">↵</button>
        <button class="icon-btn" data-delref="${i}" title="Hapus">✕</button></div>`).join('')
      : '<div class="empty" style="padding:14px">Belum ada referensi.</div>';
  }
  function openRefs() { renderRefs(); $('#refModal').classList.add('open'); }
  $('#btnRefs').onclick = openRefs;
  $('#refList').onclick = e => {
    const d = e.target.closest('[data-delref]');
    if (d) { doc.references.splice(Number(d.dataset.delref), 1); saveNow(); renderRefs(); renderOutline(); renderPreview(); }
    const c = e.target.closest('[data-cite]');
    if (c) { $('#refModal').classList.remove('open'); insertAtCursor(` [@${c.dataset.cite}]`); }
  };
  $('#refForm').onsubmit = e => {
    e.preventDefault();
    const r = Object.fromEntries(new FormData(e.target));
    r.key = r.key.trim().replace(/\s+/g, '');
    doc.references = doc.references || [];
    if (doc.references.some(x => x.key.toLowerCase() === r.key.toLowerCase())) return toast('Kunci sudah dipakai');
    doc.references.push(r);
    saveNow(); e.target.reset(); renderRefs(); renderOutline(); renderPreview();
    toast(`Ketik [@${r.key}] di teks untuk mengutip`);
  };

  $('#btnInfo').onclick = () => {
    const f = $('#infoForm');
    ['title', 'author', 'nim', 'prodi', 'year', 'advisor'].forEach(k => { f[k].value = doc[k] || ''; });
    $('#infoModal').classList.add('open');
  };
  $('#infoForm').onsubmit = e => {
    e.preventDefault();
    Object.assign(doc, Object.fromEntries(new FormData(e.target)));
    $('#docTitle').value = doc.title;
    saveNow(); renderPreview(); $('#infoModal').classList.remove('open'); toast('Info dokumen diperbarui');
  };
  $('#btnHelp').onclick = () => $('#helpModal').classList.add('open');

  // ---------- Pengaturan format ----------
  // Preset dan format standar berasal dari pedoman yang diatur admin
  const fmtForm = $('#fmtForm');
  let fmtBefore = null;
  $('#fFont').innerHTML = Object.keys(Formatter.FONT_STACK).map(n => `<option>${escapeHtml(n)}</option>`).join('');

  function fillFmt(f) { Formatter.fillForm(fmtForm, f); Formatter.sample($('#fmtSample'), f); }
  function readFmt() { return Formatter.readForm(fmtForm, Store.formatOf(doc)); }
  function previewFmt() { const f = readFmt(); Formatter.sample($('#fmtSample'), f); applyFormat(f); fitPreview(); }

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
    // pratinjau perlu terlihat supaya perubahan langsung tampak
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
    if (!keep && fmtBefore) { applyFormat(fmtBefore); fitPreview(); }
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

  // pengaturan admin diubah di tab lain: perbarui pratinjau
  window.addEventListener('storage', e => {
    if (e.key === 'ruangtulis.settings.v1' && !fmtBefore) { applyFormat(); renderPreview(); }
  });

  // ---------- Ekspor ----------
  $('#btnExport').onclick = e => { e.stopPropagation(); const m = $('#exportMenu'); m.style.display = m.style.display === 'none' ? 'block' : 'none'; };
  document.addEventListener('click', () => { $('#exportMenu').style.display = 'none'; });
  $('#exportMenu').onclick = e => {
    const t = e.target.dataset.export; if (!t) return;
    saveNow();
    if (t === 'doc') exportWord();
    if (t === 'pdf') exportPdf();
    if (t === 'txt') exportTxt();
  };
  const fileName = ext => (doc.title || 'dokumen').replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 60) + '.' + ext;
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportWord() {
    const css = Formatter.wordCss(Store.formatOf(doc));
    // gambar diganti rujukan berkas agar Word menampilkannya (format MHTML)
    const parts = [];
    const body = Formatter.render(doc).replace(
      /<img class="f-img" src="data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)" data-img="([^"]+)"([^>]*)>/g,
      (all, ext, b64, id, rest) => {
        const im = (doc.images || {})[id] || {};
        let w = Math.min(500, im.w || 500), h = im.w ? Math.round(im.h * w / im.w) : 0;
        if (h > 450) { w = Math.round(w * 450 / h); h = 450; }       // maks. ±12 cm tinggi
        const loc = `file:///C:/ruangtulis/${id}.${ext === 'jpeg' ? 'jpg' : ext}`;
        parts.push({ loc, type: 'image/' + ext, b64 });
        return `<img src="${loc}" width="${w}"${h ? ` height="${h}"` : ''}${rest}>`;
      });
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title>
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
    mht += `--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/ruangtulis/dokumen.htm\r\n\r\n${wrap76(utf8b64(html))}\r\n`;
    parts.forEach(pt => {
      mht += `--${B}\r\nContent-Type: ${pt.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${pt.loc}\r\n\r\n${wrap76(pt.b64)}\r\n`;
    });
    mht += `--${B}--\r\n`;
    download(new Blob([mht], { type: 'application/msword' }), fileName('doc'));
    toast(`File Word diunduh (dengan ${parts.length} gambar)`);
  }
  function exportPdf() {
    const mode = localStorage.getItem('ruangtulis.mode') || 'split';
    $('#preview').innerHTML = Formatter.render(doc);
    setTimeout(() => { window.print(); setMode(mode); }, 100);
  }
  function exportTxt() {
    const txt = doc.chapters.map((c, i) => `BAB ${Formatter.ROMAN[i + 1]} ${c.title}\n\n${c.body}`).join('\n\n\n');
    download(new Blob([txt], { type: 'text/plain;charset=utf-8' }), fileName('txt'));
  }

  // ---------- Mulai ----------
  $('#docTitle').value = doc.title;
  document.title = doc.title + ' · Ruang Tulis';
  const savedMode = localStorage.getItem('ruangtulis.mode') || (innerWidth < 1100 ? 'write' : 'split');
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === savedMode));
  if (savedMode !== 'split') $('#wsBody').classList.add('mode-' + savedMode);
  applyFormat();
  openChapter(cur);
  editor.focus();
});
