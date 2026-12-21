Store.ready(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const SESSION = 'ruangtulis.admin';
  // unit yang sedang diatur: S memuat kop, penanda tangan, dan penomoran unit itu (Store.saveSettings mengembalikannya)
  let unit = Store.activeUnit();
  let S = Store.getSettings(unit);
  let selFormat = S.defaultFormatId;
  let selTpl = S.templates[0] && S.templates[0].key;
  let editingNewFormat = false, editingNewTpl = false;

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3500);
  }
  function save(msg) {
    const r = Store.saveSettings(S);
    if (r && typeof r.then === 'function') {
      // mode server: tampilan langsung diperbarui, server menjawab menyusul
      r.then(() => { if (msg) toast(msg); }).catch(e => toast('Gagal menyimpan ke server: ' + e.message));
    } else if (!r) return toast('Gagal menyimpan: penyimpanan browser penuh');
    else if (msg) toast(msg);
    S = Store.getSettings(unit);
  }

  // ---------- Masuk / keluar ----------
  // Mode server: hak admin dari akun. Mode lokal: PIN sederhana.
  const SERVER = Store.mode === 'server';
  function isIn() {
    if (SERVER) return Store.user && Store.user.role === 'admin';
    try { return sessionStorage.getItem(SESSION) === '1'; } catch { return false; }
  }
  function showApp() {
    if (SERVER && !isIn()) {
      $('#login').hidden = false;
      $('#loginForm').innerHTML = `<h1>Khusus admin</h1><p class="sub">Akun <b>${escapeHtml(Store.user.username)}</b> bukan admin. Halaman ini hanya untuk admin.</p>
        <a class="btn btn-primary" href="index.html" style="width:100%;justify-content:center">Kembali ke Dashboard</a>`;
      $('#adminApp').hidden = true; return;
    }
    $('#login').hidden = isIn();
    $('#adminApp').hidden = !isIn();
    document.body.classList.toggle('server-mode', SERVER);
    if (isIn()) { renderAll(); route(); }
  }
  $('#loginForm').onsubmit = e => {
    e.preventDefault();
    if (Store.checkPin($('#pin').value)) {
      try { sessionStorage.setItem(SESSION, '1'); } catch {}
      $('#loginErr').hidden = true; $('#pin').value = '';
      showApp();
    } else {
      $('#loginErr').hidden = false; $('#pin').select();
    }
  };
  $('#btnLogout').onclick = () => {
    if (SERVER) return Store.logout();
    try { sessionStorage.removeItem(SESSION); } catch {} showApp();
  };

  // ---------- Tab (berdasarkan #hash) ----------
  const TABS = ['format', 'templat', 'sampul', 'pejabat', 'nomor'].concat(Store.mode === 'server' ? ['pengguna', 'keamanan'] : ['keamanan']);
  const TAB_INFO = {
    format: ['Pedoman Format', 'Ukuran huruf, spasi, kertas, dan margin. Huruf surat selalu Tahoma (kop surat diatur sendiri). Tiap jenis surat memakai pedoman kelompoknya; spasi baris baku 1,15.'],
    templat: ['Jenis Surat', 'Pilih jenis surat, lalu atur per bagian: Umum, Isi surat, Tanda tangan, Tata letak, Lampiran.'],
    sampul: ['Kop Surat', 'Nama instansi, alamat, logo, Bismillah, dan stempel yang tampil di kepala surat.'],
    pejabat: ['Penanda Tangan', 'Daftar pejabat penanda tangan beserta gambar tanda tangannya.'],
    nomor: ['Penomoran', 'Pola nomor surat otomatis dan nomor terakhir tiap jenis surat.'],
    pengguna: ['Pengguna', 'Akun staf dan admin yang memakai aplikasi ini.'],
    keamanan: ['Keamanan & Data', 'PIN atau kata sandi, serta ekspor dan impor pengaturan.'],
  };
  // ---------- Unit (BPL / Bidang PA / Komisariat) ----------
  const UNIT_TABS = ['sampul', 'pejabat', 'nomor'];
  function renderUnitSeg() {
    $('#admUnitSeg').innerHTML = '<span class="unit-lbl">Unit</span>' + Store.UNITS.map(x =>
      `<button type="button" data-unit="${x.id}" aria-pressed="${x.id === unit}" class="${x.id === unit ? 'on' : ''}" title="${escapeHtml(x.full)}">${escapeHtml(x.name)}</button>`).join('');
  }
  $('#admUnitSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-unit]'); if (!b || b.dataset.unit === unit) return;
    unit = b.dataset.unit; Store.setActiveUnit(unit);
    S = Store.getSettings(unit);
    loadInst();
    selSigner = S.signers[0] ? S.signers[0].id : null; editingNewSigner = !S.signers.length;
    renderSigners(); loadSignerForm();
    loadNum();
    route();
    if (location.hash === '#nomor') loadCounters();
    toast(`Mengatur unit ${Store.unitName(unit)}`);
  });
  function route() {
    const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'format';
    const info = TAB_INFO[tab];
    if (info) { $('#secTitle').textContent = info[0]; $('#secDesc').textContent = info[1]; document.title = info[0] + ' · Admin · Ruang Tulis'; }
    $$('.tab').forEach(t => { t.hidden = t.dataset.tab !== tab; });
    $$('[data-tab-link]').forEach(a => a.classList.toggle('on', a.dataset.tabLink === tab));
    if (tab === 'format') renderFormatPreview();
    if (tab === 'templat') { fillSignerPicks({ signerId: tForm.elements.signerId.value, signer2Id: tForm.elements.signer2Id.value }); fillFormatPicks(tForm.elements.formatId.value); renderTplPreview(); }
    if (tab === 'format') renderFormats();
    if (tab === 'sampul') renderCoverPreview();
    $('#unitBar').hidden = !UNIT_TABS.includes(tab);
    if (UNIT_TABS.includes(tab)) renderUnitSeg();
    if (tab === 'nomor') { renderNumSample(); loadCounters(); }
    if (tab === 'pengguna') loadUsers();
  }
  window.addEventListener('hashchange', route);

  // Pratinjau halaman A4 yang diperkecil agar muat di kartu
  const SAMPLE_DOC = {
    kind: 'surat', layout: 'surat', typeLabel: 'Surat Undangan', kode: 'UND', nomor: '007/UND/INST/XII/2026',
    tanggal: Formatter.todayIso(), tempat: '', sifat: 'Biasa', lampiran: '-', perihal: 'Undangan Rapat Koordinasi',
    kepada: 'Bapak/Ibu Dosen dan Tenaga Kependidikan\ndi\nTempat', tembusan: 'Arsip', showKop: true,
    ttd: { jabatan: 'Dekan', nama: 'Nama Pejabat, S.T., M.T.' },
    body: 'Dengan hormat,\n\nSehubungan dengan berakhirnya semester ganjil, kami mengundang Bapak/Ibu untuk hadir pada rapat koordinasi yang akan dilaksanakan pada:\n\nHari/Tanggal : Senin, 4 Januari 2027\nWaktu : 09.00 WIB s.d. selesai\nTempat : Ruang Rapat Lantai 2\nAcara : Evaluasi kegiatan akademik\n\nMengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat pada waktunya. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.',
  };
  function sampleNomor(kode, urut, tujuan, pola) {
    const N = S.numbering;
    return Formatter.nomor(pola || N.pattern, { urut, kode, instansi: tujuan === 'internal' ? N.internal : N.external, unit: S.kop.unit,
      iso: Formatter.todayIso(), digits: Number(N.digits) || 3, hijriOffset: N.hijriOffset });
  }
  function sampleDoc(extra) {
    const sig = S.signers[0], sig2 = S.signers[1] || S.signers[0];
    const t = s => s ? { jabatan: s.jabatan, nama: s.nama } : SAMPLE_DOC.ttd;
    return { ...SAMPLE_DOC, tempat: S.kop.kota, ttd: t(sig), ttd2: t(sig2), nomor: sampleNomor('UND', 7, 'eksternal'), ...extra };
  }
  // ---------- Editor baris bergaya (kop dan pihak berwenang) ----------
  const FONT_OPTS = ['', ...Object.keys(Formatter.FONT_STACK)];
  // jenis huruf per baris hanya untuk kop surat (opts.font); bagian lain memakai huruf baku Tahoma
  function rowsEditor(box, getRows, onChange, opts = {}) {
    function draw() {
      const rows = getRows();
      box.innerHTML = rows.map((r, i) => `<div class="re-row" data-i="${i}">
          <input class="re-text" data-k="text" value="${escapeHtml(r.text)}" placeholder="Teks baris ${i + 1}" aria-label="Teks baris ${i + 1}">
          <div class="re-tools">
            ${opts.font ? `<select data-k="font" aria-label="Huruf">${FONT_OPTS.map(f => `<option value="${escapeHtml(f)}" ${f === (r.font || '') ? 'selected' : ''}>${f ? escapeHtml(f) : 'Tahoma (huruf surat)'}</option>`).join('')}</select>` : ''}
            <input type="number" data-k="size" min="6" max="40" step="0.5" value="${r.size}" title="Ukuran (pt)" aria-label="Ukuran huruf (pt)">
            <input type="color" data-k="color" value="${escapeHtml(r.color || '#000000')}" title="Warna huruf" aria-label="Warna huruf">
            <button type="button" class="re-tg ${r.bold ? 'on' : ''}" data-tg="bold" title="Tebal"><b>B</b></button>
            <button type="button" class="re-tg ${r.italic ? 'on' : ''}" data-tg="italic" title="Miring"><i>I</i></button>
            <button type="button" class="re-tg ${r.underline ? 'on' : ''}" data-tg="underline" title="Garis bawah"><u>U</u></button>
            <button type="button" class="icon-btn" data-act="up" title="Naikkan">↑</button>
            <button type="button" class="icon-btn" data-act="del" title="Hapus baris">✕</button>
          </div></div>`).join('') + `<button type="button" class="btn btn-sm" data-act="add">+ Tambah baris</button>`;
    }
    box.addEventListener('input', e => {
      const row = e.target.closest('.re-row'); if (!row) return;
      const r = getRows()[+row.dataset.i], k = e.target.dataset.k;
      r[k] = k === 'size' ? (parseFloat(e.target.value) || 12) : e.target.value;
      onChange();
    });
    box.addEventListener('click', e => {
      const rows = getRows();
      const row = e.target.closest('.re-row'), i = row ? +row.dataset.i : -1;
      const tg = e.target.closest('[data-tg]'), act = e.target.closest('[data-act]');
      if (tg) { rows[i][tg.dataset.tg] = !rows[i][tg.dataset.tg]; tg.classList.toggle('on'); onChange(); return; }
      if (!act) return;
      if (act.dataset.act === 'add') { const last = rows[rows.length - 1]; rows.push({ ...(last || Store.cleanRow({})), text: '' }); }
      if (act.dataset.act === 'del') rows.splice(i, 1);
      if (act.dataset.act === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
      draw(); onChange();
      if (act.dataset.act === 'add') box.querySelector('.re-row:last-of-type .re-text')?.focus();
    });
    return { draw };
  }
  function renderPage(target, html, f) {
    const box = $(target);
    box.innerHTML = `<div class="scaler">${html}</div>`;
    const sc = box.querySelector('.scaler');
    Object.entries(Formatter.cssVars(f)).forEach(([k, v]) => sc.style.setProperty(k, v));
    const page = sc.querySelector('.f-page');
    const scale = Math.min(1, (box.clientWidth - 24) / page.offsetWidth);
    sc.style.transform = `scale(${scale})`;
    box.style.height = (page.offsetHeight * scale + 24) + 'px';
  }

  // ---------- Pedoman format ----------
  const fForm = $('#formatForm');

  function currentFormat() { return S.formats.find(f => f.id === selFormat); }
  const usedBy = fid => S.templates.filter(t => Store.pedomanId(t.key, S) === fid);

  function renderFormats() {
    $('#lockFormat').checked = !!S.lockFormat;
    $('.lock-card').classList.toggle('on', !!S.lockFormat);
    const def = S.formats.find(f => f.id === S.defaultFormatId);
    $('#lockText').innerHTML = S.lockFormat
      ? 'Setiap surat memakai pedoman jenisnya. Pengguna tidak bisa mengubah format.'
      : `Pengguna masih bisa mengubah format suratnya sendiri. Surat baru memakai pedoman jenisnya; jenis tanpa pedoman memakai <b>${escapeHtml(def ? def.name : '')}</b> (Standar).`;

    $('#formatList').innerHTML = S.formats.map(f => `
      <div class="item item-col ${f.id === selFormat && !editingNewFormat ? 'sel' : ''}" data-fid="${escapeHtml(f.id)}">
        <div class="item-head"><b>${escapeHtml(f.name)}</b>${f.id === S.defaultFormatId ? '<span class="badge">Standar</span>' : ''}</div>
        <small>${escapeHtml(Formatter.describe(f))}</small>
        <small class="used-by">${usedBy(f.id).length ? 'Dipakai: ' + usedBy(f.id).map(t => escapeHtml(t.label)).join(', ') : 'Belum dipakai jenis surat mana pun'}</small>
        <div class="item-foot">${f.id === S.defaultFormatId ? '<span class="muted-xs">Standar untuk jenis tanpa pedoman</span>' : `<button type="button" class="link-btn" data-act="default" title="Pakai untuk jenis surat yang belum punya pedoman">Jadikan standar</button>`}
          <span class="item-actions"><button type="button" class="icon-btn" data-act="dup" title="Duplikat" aria-label="Duplikat">⧉</button>
          <button type="button" class="icon-btn" data-act="del" title="Hapus" aria-label="Hapus">✕</button></span></div>
      </div>`).join('');
  }

  function loadFormatForm() {
    const f = editingNewFormat ? { name: '', ...Store.defaultFormat() } : currentFormat();
    if (!f) return;
    $('#formatFormTitle').textContent = editingNewFormat ? 'Pedoman baru' : 'Ubah pedoman';
    fForm.elements.name.value = f.name;
    Formatter.fillForm(fForm, f);
    $('#btnApplyAll').hidden = editingNewFormat;
    renderFormatPreview();
  }
  function renderFormatPreview() {
    if ($('[data-tab="format"]').hidden) return;
    const f = Formatter.readForm(fForm, Store.defaultFormat());
    renderPage('#formatPreview', Formatter.render(sampleDoc(), { settings: S }), f);
  }
  fForm.addEventListener('input', renderFormatPreview);
  fForm.addEventListener('change', renderFormatPreview);

  $('#formatList').addEventListener('click', async e => {
    const item = e.target.closest('[data-fid]'); if (!item) return;
    const id = item.dataset.fid;
    const act = e.target.closest('[data-act]')?.dataset.act;
    const f = S.formats.find(x => x.id === id);
    if (act === 'default') { S.defaultFormatId = id; save(`"${f.name}" jadi standar jenis tanpa pedoman`); }
    else if (act === 'dup') {
      const copy = { ...f, id: Store.uid(), name: f.name + ' (salinan)' };
      S.formats.push(copy); selFormat = copy.id; editingNewFormat = false; save('Pedoman diduplikat');
    } else if (act === 'del') {
      if (S.formats.length === 1) return toast('Minimal harus ada satu pedoman');
      const users = S.templates.filter(t => t.formatId === id);
      if (!(await askConfirm(`Hapus pedoman "${f.name}"? Surat yang sudah ada tidak berubah.${users.length ? ` Jenis ${users.map(t => t.label).join(', ')} beralih ke pedoman standar.` : ''}`))) return;
      S.formats = S.formats.filter(x => x.id !== id);
      users.forEach(t => { t.formatId = ''; });
      if (S.defaultFormatId === id) S.defaultFormatId = S.formats[0].id;
      if (selFormat === id) selFormat = S.defaultFormatId;
      save('Pedoman dihapus');
    } else { selFormat = id; editingNewFormat = false; }
    renderFormats(); loadFormatForm();
  });

  $('#btnNewFormat').onclick = () => { editingNewFormat = true; renderFormats(); loadFormatForm(); fForm.elements.name.focus(); };
  $('#btnCancelFormat').onclick = () => { editingNewFormat = false; renderFormats(); loadFormatForm(); };
  fForm.onsubmit = e => {
    e.preventDefault();
    const name = fForm.elements.name.value.trim() || 'Pedoman tanpa nama';
    const f = { ...Store.pickFormat(Formatter.readForm(fForm, Store.defaultFormat())), name };
    if (editingNewFormat) {
      f.id = Store.uid(); S.formats.push(f); selFormat = f.id; editingNewFormat = false;
      save('Pedoman baru disimpan');
    } else {
      const i = S.formats.findIndex(x => x.id === selFormat);
      S.formats[i] = { ...f, id: selFormat };
      save(S.lockFormat && usedBy(selFormat).length ? 'Disimpan. Surat jenis ini langsung memakai format ini.' : 'Pedoman disimpan');
    }
    renderFormats(); loadFormatForm();
  };
  $('#btnApplyAll').onclick = async () => {
    const f = currentFormat(); if (!f) return;
    const jenis = usedBy(f.id).map(t => t.label).join(', ') || 'jenis yang sudah dihapus';
    if (SERVER) {
      if (!(await askConfirm(`Timpa format surat ${jenis} milik semua pengguna dengan pedoman "${f.name}"? Isi surat tidak berubah.`, 'Terapkan'))) return;
      try { const n = await Store.applyFormatToAll(Store.pickFormat(f), f.id); toast(`Format ${n} surat diperbarui`); }
      catch (e) { toast('Gagal: ' + e.message); }
      return;
    }
    const n = Store.countForFormat(f.id);
    if (!n) return toast('Belum ada surat yang memakai pedoman ini');
    if (!(await askConfirm(`Timpa format ${n} surat (${jenis}) dengan pedoman "${f.name}"? Isi surat tidak berubah.`, 'Terapkan'))) return;
    Store.applyFormatToAll(Store.pickFormat(f), f.id);
    toast(`Format ${n} surat diperbarui`);
  };
  $('#lockFormat').onchange = e => {
    S.lockFormat = e.target.checked;
    save(S.lockFormat ? 'Format dikunci untuk semua pengguna' : 'Kunci format dibuka');
    renderFormats();
  };

  // ---------- Jenis surat ----------
  const tForm = $('#tplForm');
  function slug(s) { return (s || 'jenis').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'jenis'; }
  let tplAuthority = [], tplJudul = [], tplTentang = [], tplLamp = [];
  // gambar dan gaya seluruh isi (dari toolbar) untuk isi baku dan lampiran baku jenis surat ini
  const tplHolder = { images: {}, style: {}, get tanggal() { return Formatter.todayIso(); } };
  // gaya bawaan bila admin belum mengatur: judul 14 pt tebal bergaris bawah (SK tanpa garis bawah), TENTANG 12 pt tebal
  const DEF_J = sk => ({ font: '', size: 14, color: '#000000', bold: true, italic: false, underline: !sk });
  const DEF_T = { font: '', size: 12, color: '#000000', bold: true, italic: false, underline: false };
  const DEF_L = { font: '', size: 12, color: '#000000', bold: false, italic: false, underline: false };
  function toRows(text, styles, def) {
    const ls = String(text || '').split('\n').map(x => x.trim()).filter(Boolean);
    const st = Array.isArray(styles) ? styles : [];
    return (ls.length ? ls : ['']).map((t, i) => ({ ...def, ...(st.length ? st[Math.min(i, st.length - 1)] : {}), text: t }));
  }
  const filled = rows => rows.filter(r => String(r.text || '').trim());
  const tentangMode = () => tForm.elements.layout.value === 'naskah' && tForm.elements.useTentang.checked;
  // spasi isi surat (baris, sebelum/sesudah paragraf) = gaya cakupan "isi" yang juga diatur ikon spasi toolbar
  const SX = { before: 'sx_before', after: 'sx_after' }; // spasi baris baku 1,15, tidak diatur
  function spacingToHolder() {
    const isi = { ...((tplHolder.style || {}).isi || {}) };
    Object.entries(SX).forEach(([k, n]) => {
      const v = parseFloat(String(tForm.elements[n].value).replace(',', '.'));
      if (Number.isFinite(v)) isi[k] = v; else delete isi[k];
    });
    tplHolder.style = { ...(tplHolder.style || {}), isi };
    if (!Object.keys(isi).length) delete tplHolder.style.isi;
  }
  function fillSpacing() {
    const isi = (tplHolder.style || {}).isi || {}, f = tplFmt();
    Object.entries(SX).forEach(([k, n]) => { tForm.elements[n].value = isi[k] != null && isi[k] !== '' ? isi[k] : ''; });
    tForm.elements.sx_after.placeholder = String(f.gap).replace('.', ',');
  }
  function tplDraft() {
    const e = tForm.elements;
    spacingToHolder();
    const naskah = e.layout.value === 'naskah', tm = tentangMode(), salam = e.layout.value === 'salam';
    const tRows = filled(tplTentang), lRows = filled(tplLamp);
    return { label: e.label.value.trim(), kode: e.kode.value.trim().toUpperCase(), desc: e.desc.value.trim(), layout: salam ? 'surat' : e.layout.value,
      salam, salamBuka: e.salamBuka.value, salamTutup: e.salamTutup.value,
      judul: filled(tplJudul).map(r => r.text.trim()).join('\n').toUpperCase(),
      judulStyle: naskah ? Store.cleanStyles(filled(tplJudul)) : [],
      perihal: tm ? tRows.map(r => r.text.trim()).join('\n') : e.perihal.value.trim(),
      tentangStyle: tm ? Store.cleanStyles(tRows) : [],
      kepada: e.kepada.value, body: e.body.value,
      signers: Number(e.signers.value), jabatanPos: e.jabatanPos.value, tujuan: e.tujuan.value,
      useTentang: tm, authority: Store.cleanRows(tplAuthority),
      spacing: readNums('sp_', Formatter.SPACING_DEF), signLayout: readNums('sl_', Formatter.SIGN_DEF),
      sifat: e.sifat.value, showKop: e.showKop.value !== '0', tembusan: e.tembusan.value.trim(),
      signerId: e.signerId.value, signer2Id: e.signer2Id.value,
      marks: { sig1: e.mk_sig1.checked, sig2: e.mk_sig2.checked, stamp: e.mk_stamp.checked },
      lampiranOn: e.lampiranOn.checked, lampiranText: lRows.map(r => r.text.trim()).join('\n'), lampiranStyle: Store.cleanStyles(lRows), lampiranIsi: e.lampiranIsi.value, lampiranJudul: e.lampiranJudul.value.replace(/\s*\n\s*/g, ' ').trim(),
      lampiranTebal: e.lampiranTebal.checked, lampiranKiri: Number(String(e.lampiranKiri.value).replace(',', '.')) || 0,
      rincianRata: e.rincianRata.checked, tanggalGaya: e.tanggalGaya.value, salamGap: e.salamGap.value === '' ? 1 : Math.max(0, Math.min(20, Math.round(+e.salamGap.value) || 0)),
      nomorPola: (S.templates.find(x => x.key === selTpl && !editingNewTpl) || {}).nomorPola || '',
      formatId: e.formatId.value,
      images: { ...tplHolder.images }, style: JSON.parse(JSON.stringify(tplHolder.style || {})) };
  }
  // pilihan penanda tangan dari daftar di tab Penanda Tangan
  function fillSignerPicks(t) {
    const opts = S.signers.map(x => `<option value="${escapeHtml(x.id)}">${escapeHtml(x.nama || '-')}${x.jabatan ? ' · ' + escapeHtml(x.jabatan.replace(/\n/g, ' ')) : ''}</option>`).join('');
    const none = '<option value="">(belum ada penanda tangan)</option>';
    ['signerId', 'signer2Id'].forEach((k, i) => {
      const sel = tForm.elements[k];
      sel.innerHTML = opts || none;
      const want = t[k] && S.signers.some(x => x.id === t[k]) ? t[k] : (S.signers[i] || S.signers[0] || {}).id;
      if (want) sel.value = want;
    });
  }
  // pilihan pedoman format dari menu Pedoman Format
  function fillFormatPicks(want) {
    const def = S.formats.find(f => f.id === S.defaultFormatId);
    const sel = tForm.elements.formatId;
    sel.innerHTML = `<option value="">Pedoman standar (${escapeHtml(def ? def.name : '-')})</option>` +
      S.formats.map(f => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`).join('');
    sel.value = want && S.formats.some(f => f.id === want) ? want : '';
  }
  // format halaman pratinjau jenis surat = pedoman yang dipilih di formulir
  function tplFmt() {
    const id = tForm.elements.formatId.value;
    return Store.pickFormat(S.formats.find(f => f.id === id) || S.formats.find(f => f.id === S.defaultFormatId));
  }
  function syncSignerFields() {
    const two = tForm.elements.signers.value === '2';
    $('#tSigner2Field').hidden = !two; $('#mkSig2Wrap').hidden = !two;
    $('#lblTSigner1').textContent = two ? 'Penanda tangan pertama (kiri)' : 'Penanda tangan';
    $('#lblMkSig1').textContent = two ? 'Tanda tangan pertama' : 'Tanda tangan';
  }
  // jarak naskah (pt) dan letak blok tanda tangan (cm)
  function readNums(prefix, def) {
    return Object.fromEntries(Object.entries(def).map(([k, d]) => {
      const el = tForm.elements[prefix + k], v = el ? parseFloat(String(el.value).replace(',', '.')) : NaN;
      return [k, Number.isFinite(v) && v >= 0 ? v : d];
    }));
  }
  function fillNums(prefix, def, val) {
    Object.entries(def).forEach(([k, d]) => { const el = tForm.elements[prefix + k]; if (el) el.value = (val && val[k] != null) ? val[k] : d; });
  }
  const authEditor = rowsEditor($('#authRows'), () => tplAuthority, () => renderTplPreview());
  const judulEditor = rowsEditor($('#judulRows'), () => tplJudul, () => renderTplPreview());
  const tentangEditor = rowsEditor($('#tentangRows'), () => tplTentang, () => renderTplPreview());
  const lampEditor = rowsEditor($('#lampRows'), () => tplLamp, () => renderTplPreview());
  // bagian formulir jenis surat (Umum · Isi surat · Tanda tangan · Tata letak · Lampiran)
  let tplSec = 'umum';
  function showTplSec(sec) {
    tplSec = sec;
    tForm.querySelectorAll('.tpl-sec').forEach(el => { el.hidden = el.dataset.sec !== sec; });
    $('#tplSecs').querySelectorAll('[data-sec]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sec === sec)));
  }
  $('#tplSecs').addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (b) showTplSec(b.dataset.sec); });
  // kolom wajib yang kosong di bagian tersembunyi: buka bagiannya dulu
  tForm.addEventListener('invalid', e => { const sec = e.target.closest('.tpl-sec'); if (sec && sec.hidden) showTplSec(sec.dataset.sec); }, true);
  function syncLamp() { const on = tForm.elements.lampiranOn.checked; $('#lampFields').hidden = !on; $('#lampBadge').hidden = !on; }
  function renderTpls() {
    $('#tplList').innerHTML = S.templates.map(t => `
      <div class="item item-col ${t.key === selTpl && !editingNewTpl ? 'sel' : ''}" data-tkey="${escapeHtml(t.key)}">
        <div class="item-head"><b>${escapeHtml(t.label)}</b><span class="code-chip">${escapeHtml(t.kode)}</span></div>
        <small>${t.layout === 'naskah' ? 'Naskah berjudul' : t.salam ? 'Surat dinas bersalam' : 'Surat dinas'}${t.desc ? ' · ' + escapeHtml(t.desc) : ''}</small>
        <div class="item-foot"><span></span><span class="item-actions"><button type="button" class="icon-btn" data-act="del" title="Hapus jenis surat" aria-label="Hapus ${escapeHtml(t.label)}">✕</button></span></div>
      </div>`).join('');
  }
  function syncTplLayout() {
    const lay = tForm.elements.layout.value;
    tForm.querySelectorAll('[data-tl]').forEach(el => { el.hidden = !el.dataset.tl.split(' ').includes(lay); });
    const tm = tentangMode();
    $('#tentangField').hidden = !tm; $('#perihalField').hidden = tm;
    tForm.querySelectorAll('[data-sk]').forEach(el => { el.hidden = !tm; });
    tForm.querySelectorAll('[data-nosk]').forEach(el => { el.hidden = tm; });
  }
  function loadTplForm() {
    let t = editingNewTpl ? { label: '', kode: '', desc: '', layout: 'surat', judul: '', perihal: '', kepada: 'Bapak/Ibu ...\ndi\nTempat', body: 'Dengan hormat,\n\n...\n\nDemikian surat ini kami sampaikan. Atas perhatiannya, kami ucapkan terima kasih.' } : S.templates.find(x => x.key === selTpl);
    if (!t) return;
    t = { ...t, layout: t.salam && t.layout !== 'naskah' ? 'salam' : t.layout };
    $('#tplFormTitle').textContent = editingNewTpl ? 'Jenis surat baru' : 'Ubah jenis surat';
    ['label', 'kode', 'desc', 'layout', 'perihal', 'kepada', 'body', 'jabatanPos'].forEach(k => { tForm.elements[k].value = t[k] || ''; });
    tplJudul = toRows(t.judul, t.judulStyle, DEF_J(t.useTentang));
    tplTentang = toRows(t.perihal, t.tentangStyle, DEF_T);
    judulEditor.draw(); tentangEditor.draw();
    tForm.elements.signers.value = String(t.signers || 1);
    tForm.elements.tujuan.value = t.tujuan || (t.layout === 'naskah' ? 'internal' : 'eksternal');
    tForm.elements.jabatanPos.value = t.jabatanPos || 'atas';
    tForm.elements.useTentang.checked = !!t.useTentang;
    tplAuthority = JSON.parse(JSON.stringify(t.authority || []));
    authEditor.draw();
    fillNums('sp_', Formatter.SPACING_DEF, t.spacing);
    fillNums('sl_', Formatter.SIGN_DEF, t.signLayout);
    const e = tForm.elements, mk = t.marks || {};
    e.sifat.value = t.sifat || 'Biasa';
    e.showKop.value = t.showKop === false ? '0' : '1';
    e.tembusan.value = t.tembusan || '';
    e.mk_sig1.checked = !!mk.sig1; e.mk_sig2.checked = !!mk.sig2; e.mk_stamp.checked = !!mk.stamp;
    e.lampiranOn.checked = !!t.lampiranOn;
    tplLamp = toRows(t.lampiranText == null ? '1 (satu) berkas' : t.lampiranText, t.lampiranStyle, DEF_L);
    lampEditor.draw();
    e.salamBuka.value = t.salamBuka == null ? "Assalamu'alaikum Wr. Wb." : t.salamBuka;
    e.salamTutup.value = t.salamTutup == null ? "Billahittaufiq Wal Hidayah\nWassalamu'alaikum Wr. Wb." : t.salamTutup;
    e.lampiranIsi.value = t.lampiranIsi || '';
    e.lampiranJudul.value = Formatter.lampHeadPattern({ lampiranJudul: t.lampiranJudul, useTentang: t.useTentang });
    e.lampiranTebal.checked = t.lampiranTebal !== false; e.lampiranKiri.value = t.lampiranKiri || 0;
    e.rincianRata.checked = !!t.rincianRata; e.tanggalGaya.value = t.tanggalGaya === 'kota' ? 'kota' : 'penetapan';
    e.salamGap.value = t.salamGap == null ? 1 : t.salamGap;
    fillSignerPicks(t); syncSignerFields(); fillFormatPicks(t.formatId);
    tplHolder.images = JSON.parse(JSON.stringify(t.images || {}));
    tplHolder.style = JSON.parse(JSON.stringify(t.style || {}));
    fillSpacing();
    $('#btnDelTpl').hidden = editingNewTpl;
    syncLamp(); showTplSec(editingNewTpl ? 'umum' : tplSec);
    syncTplLayout(); renderTplPreview(); setDirty(false);
  }
  function renderTplPreview() {
    if ($('[data-tab="templat"]').hidden) return;
    const t = tplDraft();
    const sg = id => { const x = S.signers.find(y => y.id === id); return x ? { jabatan: x.jabatan, nama: x.nama, img: x.img || '' } : undefined; };
    const lampOn = t.lampiranOn;
    const doc = sampleDoc({ type: '__draft', layout: t.layout, typeLabel: t.label, judul: t.judul || t.label, perihal: t.perihal, kepada: t.kepada, body: t.body,
      signCount: t.signers, jabatanPos: t.jabatanPos, useTentang: t.useTentang, authority: t.authority, tujuan: t.tujuan,
      nomor: sampleNomor(t.kode || 'UM', 1, t.tujuan, t.nomorPola),
      sifat: t.sifat, showKop: t.showKop, tembusan: t.tembusan, salam: t.salam, salamBuka: t.salamBuka, salamTutup: t.salamTutup,
      ...(sg(t.signerId) ? { ttd: sg(t.signerId) } : {}), ...(sg(t.signer2Id) ? { ttd2: sg(t.signer2Id) } : {}),
      stampImg: (S.kop && S.kop.stempel) || '',
      marks: { sig1: { on: t.marks.sig1 }, sig2: { on: t.marks.sig2 }, stamp: { on: t.marks.stamp } },
      lampiranOn: lampOn, lampiranIsi: t.lampiranIsi, lampiranJudul: t.lampiranJudul, lampiranTebal: t.lampiranTebal, lampiranKiri: t.lampiranKiri,
      rincianRata: t.rincianRata, tanggalGaya: t.layout === 'naskah' ? t.tanggalGaya : 'penetapan', salamGap: t.salamGap, images: t.images, style: t.style,
      lampiran: lampOn ? (t.lampiranText || '1 (satu) berkas') : '-' });
    const settings = { ...S, templates: [{ key: '__draft', judulStyle: t.judulStyle, tentangStyle: t.tentangStyle, lampiranStyle: t.lampiranStyle, spacing: t.spacing, signLayout: t.signLayout }] };
    renderPage('#tplPreview', Formatter.render(doc, { settings }), tplFmt());
    updateQuick();
  }
  tForm.addEventListener('input', renderTplPreview);
  tForm.addEventListener('change', e => {
    if (e.target.name === 'useTentang') {
      // pindahkan teks antara kolom Perihal dan baris TENTANG
      if (e.target.checked) { tplTentang = toRows(tForm.elements.perihal.value, filled(tplTentang).length ? Store.cleanStyles(tplTentang) : [], DEF_T); tentangEditor.draw(); }
      else tForm.elements.perihal.value = filled(tplTentang).map(r => r.text.trim()).join('\n');
    }
    if (e.target.name === 'layout' || e.target.name === 'useTentang') { syncTplLayout(); renderTplPreview(); }
    if (e.target.name === 'signers') { syncSignerFields(); renderTplPreview(); }
    if (e.target.name === 'lampiranOn') syncLamp();
    if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') renderTplPreview();
  });
  // perubahan yang belum disimpan tidak hilang diam-diam saat pindah jenis surat
  const tplDirty = () => !$('#qSave').hidden;
  const okToLeave = async () => !tplDirty() || askConfirm('Perubahan pada jenis surat ini belum disimpan. Buang perubahan?', 'Buang');
  $('#tplList').onclick = async e => {
    const it = e.target.closest('[data-tkey]'); if (!it) return;
    if (e.target.closest('[data-act=del]')) return delTpl(it.dataset.tkey);
    if (it.dataset.tkey === selTpl && !editingNewTpl) return;
    if (!(await okToLeave())) return;
    selTpl = it.dataset.tkey; editingNewTpl = false; renderTpls(); loadTplForm();
  };
  $('#btnNewTpl').onclick = async () => { if (!(await okToLeave())) return; editingNewTpl = true; renderTpls(); loadTplForm(); tForm.elements.label.focus(); };
  $('#btnCancelTpl').onclick = () => { editingNewTpl = false; renderTpls(); loadTplForm(); };
  tForm.onsubmit = e => {
    e.preventDefault();
    const data = tplDraft();
    if (!/^[A-Za-z0-9.\-]{1,16}$/.test(data.kode)) return toast('Kode nomor: huruf, angka, titik, atau strip (maks. 16)');
    if (editingNewTpl) {
      let key = slug(data.label); while (S.templates.some(t => t.key === key)) key += '-2';
      S.templates.push({ key, ...data }); selTpl = key; editingNewTpl = false;
    } else {
      const i = S.templates.findIndex(t => t.key === selTpl);
      S.templates[i] = { ...S.templates[i], key: selTpl, ...data };
    }
    save('Jenis surat disimpan. Kelengkapan surat ikut berubah saat surat dibuka.');
    renderTpls(); loadTplForm(); loadNum();
  };
  // hapus jenis surat (dari tombol ✕ di daftar atau tombol Hapus jenis di formulir)
  async function delTpl(key) {
    if (S.templates.length === 1) return toast('Minimal harus ada satu jenis surat');
    const t = S.templates.find(x => x.key === key); if (!t) return;
    const editing = key === selTpl && !editingNewTpl;
    const msg = `Hapus jenis "${t.label}"? Surat yang sudah dibuat tidak berubah.${editing && tplDirty() ? ' Perubahan yang belum disimpan ikut dibuang.' : ''}`;
    if (!(await askConfirm(msg, 'Hapus'))) return;
    S.templates = S.templates.filter(x => x.key !== key);
    save(`Jenis "${t.label}" dihapus`);
    if (editing) { selTpl = S.templates[0].key; renderTpls(); loadTplForm(); } else renderTpls();
    loadNum();
  }
  $('#btnDelTpl').onclick = () => delTpl(selTpl);
  $('#btnResetTpl').onclick = async () => {
    if (!(await askConfirm('Kembalikan semua jenis surat ke bawaan? Jenis buatan sendiri akan hilang.', 'Kembalikan'))) return;
    S.templates = Store.builtinTemplates(); selTpl = S.templates[0].key; editingNewTpl = false;
    save('Jenis surat dikembalikan ke bawaan'); renderTpls(); loadTplForm();
  };

  // ---------- Kop surat ----------
  const iForm = $('#instForm');
  let kopEdit = null; // salinan kop yang sedang diubah (disimpan saat tombol Simpan)
  const KOP_FIELDS = ['alamat', 'kontak', 'kota', 'unit'];
  const kopRowsEditor = rowsEditor($('#kopRows'), () => kopEdit.rows, () => renderCoverPreview(), { font: true });
  function loadInst() {
    kopEdit = JSON.parse(JSON.stringify(S.kop));
    KOP_FIELDS.forEach(k => { iForm.elements[k].value = kopEdit[k] || ''; });
    kopRowsEditor.draw(); showLogos();
  }
  // ---------- Picture Format logo ----------
  const WRAP_INFO = {
    inline: ['Sejajar teks', 'In Line with Text', 'Logo di kolomnya sendiri, nama instansi ikut menyempit.'],
    square: ['Persegi', 'Square', 'Teks mengalir di sekitar kotak logo.'],
    tight: ['Rapat', 'Tight', 'Teks mengikuti bentuk logo (paling terasa pada PNG transparan).'],
    through: ['Menembus', 'Through', 'Teks boleh masuk ke celah bentuk logo.'],
    topBottom: ['Atas dan bawah', 'Top and Bottom', 'Logo di barisnya sendiri, teks mulai di bawahnya.'],
    behind: ['Di belakang teks', 'Behind Text', 'Logo di belakang teks. Nama instansi tidak bergeser.'],
    front: ['Di depan teks', 'In Front of Text', 'Logo di atas teks. Nama instansi tidak bergeser.'],
  };
  const WRAP_ICON = {
    inline: '<rect x="3" y="9" width="7" height="6" fill="currentColor" opacity=".35"/><path d="M12 12h9M3 6h18M3 18h18"/>',
    square: '<rect x="3" y="7" width="8" height="8" fill="currentColor" opacity=".35"/><path d="M13 7h8M13 11h8M13 15h8M3 19h18M3 3h18"/>',
    tight: '<circle cx="7" cy="11" r="4" fill="currentColor" opacity=".35"/><path d="M12 7h9M13 11h8M12 15h9M3 19h18M3 3h18"/>',
    through: '<circle cx="7" cy="11" r="4" fill="currentColor" opacity=".35"/><path d="M9 7h12M11 11h10M9 15h12M3 19h18M3 3h18"/>',
    topBottom: '<rect x="3" y="8" width="8" height="7" fill="currentColor" opacity=".35"/><path d="M3 4h18M3 19h18"/>',
    behind: '<rect x="6" y="6" width="12" height="12" fill="currentColor" opacity=".25"/><path d="M3 8h18M3 12h18M3 16h18"/>',
    front: '<path d="M3 8h18M3 12h18M3 16h18" opacity=".5"/><rect x="6" y="6" width="12" height="12" fill="currentColor" opacity=".6"/>',
  };
  const logoKey = side => side === 'left' ? 'logoLeft' : 'logoRight';
  // rasio tinggi/lebar yang tampak setelah dipangkas
  const aspect = l => l.ratio ? l.ratio * (1 - (l.crop.t + l.crop.b) / 100) / (1 - (l.crop.l + l.crop.r) / 100) : null;
  const r2 = v => Math.round(v * 100) / 100;
  function fillLogo(side, skip) {
    const l = kopEdit[logoKey(side)], slot = $(`.logo-slot[data-side="${side}"]`);
    slot.querySelectorAll('[data-num]').forEach(inp => {
      if (inp === skip) return;
      const k = inp.dataset.num;
      inp.value = !l ? '' : k === 'h' ? (l.h || (aspect(l) ? r2(l.w * aspect(l)) : '')) : l[k];
      inp.disabled = !l;
    });
    slot.querySelectorAll('[data-crop]').forEach(inp => { if (inp !== skip) inp.value = l ? l.crop[inp.dataset.crop] : ''; inp.disabled = !l; });
    const lock = slot.querySelector('[data-lock]'); lock.checked = !l || l.lock !== false; lock.disabled = !l;
    slot.querySelectorAll('[name^="wrap-"]').forEach(r => { r.checked = !!l && r.value === l.wrap; r.disabled = !l; });
    const w = l ? WRAP_INFO[l.wrap] : null;
    slot.querySelector('[data-wrap-note]').textContent = w ? w[2] : 'Unggah logo dulu.';
  }
  function showLogos() {
    ['left', 'right'].forEach(side => {
      const key = logoKey(side), l = kopEdit[key];
      $(`[data-box="${side}"]`).innerHTML = l ? `<img src="${l.data}" alt="Logo">` : 'Belum ada';
      const slot = $(`.logo-slot[data-side="${side}"]`);
      const box = slot.querySelector('.pf-wraps');
      if (!box.children.length) box.innerHTML = Store.WRAPS.map(w => `<label class="pf-wrap" title="${WRAP_INFO[w][0]} (${WRAP_INFO[w][1]})">
          <input type="radio" name="wrap-${side}" value="${w}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${WRAP_ICON[w]}</svg>
          <span>${WRAP_INFO[w][0]}</span></label>`).join('');
      slot.querySelector('[data-remove]').hidden = !l;
      slot.querySelector('[data-pf-panel]').classList.toggle('off', !l);
      fillLogo(side);
      // logo lama belum punya rasio: baca dari gambarnya
      if (l && !l.ratio) {
        const im = new Image();
        im.onload = () => {
          const cur = kopEdit[key]; if (!cur || cur.data !== l.data || !im.width) return;
          cur.ratio = im.height / im.width; if (!cur.h) cur.h = r2(cur.w * aspect(cur));
          fillLogo(side); renderCoverPreview();
        };
        im.src = l.data;
      }
    });
    const b = kopEdit.bismillah || Store.BISMILLAH;
    iForm.elements.bismShow.checked = b.show !== false;
    iForm.elements.bismSize.value = b.size; iForm.elements.bismW.value = b.w;
    iForm.elements.bismSize.closest('.field').hidden = !!b.data;
    iForm.elements.bismW.closest('.field').hidden = !b.data;
    $('#bismInfo').textContent = b.data ? 'Memakai gambar Bismillah unggahan.' : 'Memakai kaligrafi bawaan (font Amiri). Bisa diganti gambar sendiri:';
    iForm.querySelector('[data-remove="bism"]').hidden = !b.data;
    $('#stampThumb').innerHTML = kopEdit.stempel ? `<img src="${kopEdit.stempel}" alt="Stempel">` : 'Belum ada';
    iForm.querySelector('[data-remove="stamp"]').hidden = !kopEdit.stempel;
  }
  function kopDraft() {
    KOP_FIELDS.forEach(f => { kopEdit[f] = iForm.elements[f].value.trim(); });
    kopEdit.bismillah = Store.cleanBismillah({ ...(kopEdit.bismillah || {}), show: iForm.elements.bismShow.checked,
      size: iForm.elements.bismSize.value, w: iForm.elements.bismW.value });
    return kopEdit;
  }
  let coverScale = 1, coverFrame = 0;
  function renderCoverPreview() {
    if ($('[data-tab="sampul"]').hidden || !kopEdit) return;
    const kop = kopDraft();
    renderPage('#coverPreview', Formatter.render(sampleDoc({ tempat: kop.kota }), { settings: { ...S, kop } }), Store.defaultFormat());
    const sc = $('#coverPreview .scaler');
    coverScale = sc ? (parseFloat((sc.style.transform.match(/scale\(([\d.]+)\)/) || [])[1]) || 1) : 1;
  }
  const renderCoverSoon = () => { if (!coverFrame) coverFrame = requestAnimationFrame(() => { coverFrame = 0; renderCoverPreview(); }); };
  function setLogo(side, next, skip) {
    kopEdit[logoKey(side)] = Store.cleanLogo(next);
    fillLogo(side, skip); renderCoverSoon();
  }
  iForm.addEventListener('input', e => {
    const t = e.target, slot = t.closest('.logo-slot');
    if (slot && (t.dataset.num || t.dataset.crop)) {
      const side = slot.dataset.side, l = kopEdit[logoKey(side)], v = parseFloat(t.value);
      if (!l || isNaN(v)) return;
      const next = { ...l, crop: { ...l.crop } };
      if (t.dataset.crop) next.crop[t.dataset.crop] = v; else next[t.dataset.num] = v;
      const a = aspect(next);
      if (next.lock !== false && a) {
        if (t.dataset.num === 'w' || t.dataset.crop) next.h = r2(next.w * a);
        if (t.dataset.num === 'h') next.w = r2(next.h / a);
      }
      return setLogo(side, next, t);
    }
    renderCoverPreview();
  });
  function readImage(file, max, done, clearWhite) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast('Gunakan gambar PNG, JPG, atau WebP');
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      if (clearWhite) {
        // tanda tangan/stempel hasil pindai: latar putih jadi transparan agar tidak menutupi teks
        const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
        let opaque = true;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { opaque = false; break; }
        if (opaque) {
          for (let i = 0; i < d.length; i += 4) {
            const lo = Math.min(d[i], d[i + 1], d[i + 2]);
            if (lo > 235) d[i + 3] = 0; else if (lo > 200) d[i + 3] = Math.round(255 * (235 - lo) / 35);
          }
          g.putImageData(px, 0, 0);
        }
      }
      URL.revokeObjectURL(img.src);
      done(c.toDataURL('image/png'), c.height / c.width);
    };
    img.onerror = () => toast('Gambar tidak bisa dibaca');
    img.src = URL.createObjectURL(file);
  }
  iForm.addEventListener('change', e => {
    const t = e.target, slot = t.closest('.logo-slot');
    if (slot && t.name && t.name.startsWith('wrap-')) {
      const side = slot.dataset.side; setLogo(side, { ...kopEdit[logoKey(side)], wrap: t.value });
      return toast(`Tata letak: ${WRAP_INFO[t.value][0]}`);
    }
    if (slot && t.hasAttribute('data-lock')) {
      const side = slot.dataset.side, l = kopEdit[logoKey(side)], next = { ...l, lock: t.checked };
      if (t.checked && aspect(next)) next.h = r2(next.w * aspect(next));
      return setLogo(side, next);
    }
    const side = t.dataset.file; if (!side) return;
    const file = t.files[0]; if (!file) return;
    if (side === 'bism') {
      return readImage(file, 1400, data => { kopEdit.bismillah = { ...kopDraft().bismillah, data, show: true }; t.value = ''; showLogos(); renderCoverPreview(); });
    }
    if (side === 'stamp') {
      return readImage(file, 900, data => { kopEdit.stempel = data; t.value = ''; showLogos(); toast('Stempel dipasang. Simpan kop surat untuk memakainya.'); }, true);
    }
    readImage(file, 600, (data, ratio) => {
      const key = logoKey(side), old = kopEdit[key];
      const w = (old && old.w) || 2.3;
      kopEdit[key] = Store.cleanLogo({ data, ratio, w, h: r2(w * ratio), x: 0, y: 0, wrap: (old && old.wrap) || 'front', lock: true });
      t.value = '';
      showLogos(); renderCoverPreview();
      slot.querySelector('[data-pf-panel]').open = true;
    });
  });
  iForm.addEventListener('click', e => {
    const reset = e.target.dataset.reset;
    if (reset) {
      const l = kopEdit[logoKey(reset)]; if (!l) return;
      const next = { ...l, crop: { t: 0, r: 0, b: 0, l: 0 }, w: 2.3, lock: true };
      next.h = l.ratio ? r2(2.3 * l.ratio) : null;
      return setLogo(reset, next);
    }
    const side = e.target.dataset.remove; if (!side) return;
    if (side === 'bism') kopEdit.bismillah = { ...kopDraft().bismillah, data: '' };
    else if (side === 'stamp') kopEdit.stempel = '';
    else kopEdit[logoKey(side)] = null;
    showLogos(); renderCoverPreview();
  });
  // seret logo di pratinjau: pindah (✥) atau ubah ukuran dari sudut kanan bawah (⤡)
  const CM = 37.795;
  let logoDrag = null;
  function logoHit(e) {
    const el = e.target.closest && e.target.closest('#coverPreview [data-logo]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const corner = e.clientX > r.right - 10 && e.clientY > r.bottom - 10;
    return { el, side: el.dataset.logo, mode: corner ? 'resize' : 'move' };
  }
  $('#coverPreview').addEventListener('mousemove', e => {
    if (logoDrag) return;
    const h = logoHit(e);
    $('#coverPreview').style.cursor = h ? (h.mode === 'resize' ? 'nwse-resize' : 'move') : '';
  });
  $('#coverPreview').addEventListener('mousedown', e => {
    const h = logoHit(e); if (!h) return;
    e.preventDefault();
    const key = logoKey(h.side), st = kopEdit[key];
    logoDrag = { ...h, key, start: { ...st, crop: { ...st.crop }, h: st.h || (aspect(st) ? st.w * aspect(st) : null) }, x0: e.clientX, y0: e.clientY };
    document.body.classList.add(h.mode === 'resize' ? 'logo-resizing' : 'logo-moving');
  });
  window.addEventListener('mousemove', e => {
    if (!logoDrag) return;
    const d = logoDrag, dx = (e.clientX - d.x0) / coverScale / CM, dy = (e.clientY - d.y0) / coverScale / CM;
    const st = d.start, a = aspect(st);
    let next;
    if (d.mode === 'resize') {
      if (st.lock !== false && a) { const w = r2(st.w + Math.max(dx, dy / a)); next = { ...st, w, h: r2(w * a) }; }
      else next = { ...st, w: r2(st.w + dx), h: st.h ? r2(st.h + dy) : null };
    } else next = { ...st, x: Math.round((st.x + dx) * 10) / 10, y: Math.round((st.y + dy) * 10) / 10 };
    setLogo(d.side, next);
  });
  window.addEventListener('mouseup', () => {
    if (!logoDrag) return;
    logoDrag = null;
    document.body.classList.remove('logo-resizing', 'logo-moving');
    showLogos(); renderCoverPreview();
    toast('Logo diubah. Klik Simpan Kop Surat.');
  });
  iForm.onsubmit = e => {
    e.preventDefault();
    if (!kopDraft().rows.some(r => r.text.trim())) return toast('Isi minimal satu baris nama instansi');
    S.kop = { ...kopDraft(), rows: Store.cleanRows(kopEdit.rows) };
    save('Kop surat disimpan');
    loadInst(); renderCoverPreview();
  };

  // ---------- Penanda tangan ----------
  const sForm = $('#signerForm');
  let selSigner = S.signers[0] ? S.signers[0].id : null, editingNewSigner = !S.signers.length;
  function renderSigners() {
    $('#signerList').innerHTML = S.signers.length ? S.signers.map((x, i) => `
      <div class="item ${x.id === selSigner && !editingNewSigner ? 'sel' : ''}" data-sid="${escapeHtml(x.id)}">
        <div class="grow"><b>${escapeHtml(x.nama || '-')}</b><small>${escapeHtml(x.jabatan.replace(/\n/g, ' '))}</small></div>
        <span class="item-actions"><button type="button" class="icon-btn" data-act="up" data-i="${i}" title="Naikkan">↑</button></span>
      </div>`).join('') : '<p class="muted">Belum ada penanda tangan.</p>';
  }
  let sigImg = '';
  function showSigImg() {
    $('#sigThumb').innerHTML = sigImg ? `<img src="${sigImg}" alt="Tanda tangan">` : 'Belum ada';
    $('#btnSigDel').hidden = !sigImg;
  }
  function loadSignerForm() {
    const x = editingNewSigner ? { jabatan: '', nama: '' } : S.signers.find(y => y.id === selSigner);
    if (!x) { editingNewSigner = true; return loadSignerForm(); }
    $('#signerFormTitle').textContent = editingNewSigner ? 'Penanda tangan baru' : 'Ubah penanda tangan';
    ['jabatan', 'nama'].forEach(k => { sForm.elements[k].value = x[k] || ''; });
    sigImg = x.img || ''; showSigImg();
    $('#btnDelSigner').hidden = editingNewSigner;
  }
  $('#sigFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    readImage(f, 900, data => { sigImg = data; e.target.value = ''; showSigImg(); toast('Gambar tanda tangan dipasang. Klik Simpan.'); }, true);
  });
  $('#btnSigDel').onclick = () => { sigImg = ''; showSigImg(); };
  $('#signerList').onclick = e => {
    const up = e.target.closest('[data-act="up"]');
    if (up) {
      const i = +up.dataset.i; if (i > 0) { [S.signers[i - 1], S.signers[i]] = [S.signers[i], S.signers[i - 1]]; save('Urutan diubah'); }
      return renderSigners();
    }
    const it = e.target.closest('[data-sid]'); if (!it) return;
    selSigner = it.dataset.sid; editingNewSigner = false; renderSigners(); loadSignerForm();
  };
  $('#btnNewSigner').onclick = () => { editingNewSigner = true; renderSigners(); loadSignerForm(); sForm.elements.nama.focus(); };
  $('#btnCancelSigner').onclick = () => { editingNewSigner = !S.signers.length; renderSigners(); loadSignerForm(); };
  sForm.onsubmit = e => {
    e.preventDefault();
    const data = { jabatan: sForm.elements.jabatan.value.trim(), nama: sForm.elements.nama.value.trim(), img: sigImg };
    if (editingNewSigner) { const id = Store.uid(); S.signers.push({ id, ...data }); selSigner = id; editingNewSigner = false; }
    else { const i = S.signers.findIndex(y => y.id === selSigner); S.signers[i] = { id: selSigner, ...data }; }
    save('Penanda tangan disimpan'); renderSigners(); loadSignerForm();
  };
  $('#btnDelSigner').onclick = async () => {
    const x = S.signers.find(y => y.id === selSigner); if (!x) return;
    if (!(await askConfirm(`Hapus ${x.nama} dari daftar penanda tangan? Surat yang sudah dibuat tidak berubah.`))) return;
    S.signers = S.signers.filter(y => y.id !== selSigner);
    selSigner = S.signers[0] ? S.signers[0].id : null; editingNewSigner = !S.signers.length;
    save('Penanda tangan dihapus'); renderSigners(); loadSignerForm();
  };

  // ---------- Penomoran ----------
  const nForm = $('#numForm');
  function loadNum() {
    const N = S.numbering, e = nForm.elements;
    e.pattern.value = N.pattern; e.digits.value = String(N.digits || 3);
    e.internal.value = N.internal || 'A'; e.external.value = N.external || 'B';
    e.resetYear.value = N.resetYear || 'hijriah'; e.hijriOffset.value = String(N.hijriOffset || 0);
    e.showHijri.checked = N.showHijri !== false;
    $('#polaList').innerHTML = S.templates.map(t => `<label class="pola-row"><span><b>${escapeHtml(t.label)}</b> <span class="code-chip">${escapeHtml(t.kode)}</span></span>
      <input name="pola_${escapeHtml(t.key)}" data-pola="${escapeHtml(t.key)}" value="${escapeHtml(t.nomorPola || '')}" placeholder="ikut pola umum" spellcheck="false"><small data-pola-sample="${escapeHtml(t.key)}"></small></label>`).join('');
    renderNumSample();
  }
  function numDraft() {
    const e = nForm.elements;
    return { pattern: e.pattern.value.trim(), digits: +e.digits.value || 3, internal: e.internal.value.trim() || 'A', external: e.external.value.trim() || 'B',
      resetYear: e.resetYear.value, hijriOffset: +e.hijriOffset.value || 0, showHijri: e.showHijri.checked, v: 3 };
  }
  function renderNumSample() {
    const N = numDraft(), t = S.templates[0] || { kode: 'UND' }, iso = Formatter.todayIso();
    const one = ins => Formatter.nomor(N.pattern, { urut: 7, kode: t.kode, instansi: ins, unit: S.kop.unit, iso, digits: N.digits, hijriOffset: N.hijriOffset });
    $('#numSample').innerHTML = `${escapeHtml(one(N.internal))} <small>(internal)</small><br>${escapeHtml(one(N.external))} <small>(eksternal)</small>`;
    document.querySelectorAll('#polaList [data-pola]').forEach(inp => {
      const t2 = S.templates.find(x => x.key === inp.dataset.pola) || {}, pola = inp.value.trim();
      const out = document.querySelector(`[data-pola-sample="${CSS.escape(inp.dataset.pola)}"]`);
      inp.classList.toggle('bad', !!pola && !pola.includes('{urut}'));
      out.textContent = '→ ' + Formatter.nomor(pola.includes('{urut}') ? pola : N.pattern, { urut: 7, kode: t2.kode || 'UM', instansi: t2.tujuan === 'internal' ? N.internal : N.external, unit: S.kop.unit, iso, digits: N.digits, hijriOffset: N.hijriOffset });
    });
    $('#hijriToday').textContent = `Hari ini: ${Formatter.tanggal(iso)} = ${Formatter.tanggalH(iso, N.hijriOffset) || '(kalender Hijriah tidak didukung browser ini)'}`;
  }
  nForm.addEventListener('input', renderNumSample);
  nForm.addEventListener('change', renderNumSample);
  nForm.onsubmit = e => {
    e.preventDefault();
    const N = numDraft();
    if (!N.pattern.includes('{urut}')) return toast('Pola harus memuat {urut}');
    if (![N.internal, N.external].every(x => /^[A-Za-z0-9.\-]{1,8}$/.test(x))) return toast('Kode internal/eksternal: huruf atau angka, maks. 8');
    const polas = [...document.querySelectorAll('#polaList [data-pola]')].map(inp => [inp.dataset.pola, inp.value.trim()]);
    const bad = polas.find(([, v]) => v && !v.includes('{urut}'));
    if (bad) return toast(`Pola khusus ${(S.templates.find(t => t.key === bad[0]) || {}).label || ''} harus memuat {urut} (atau kosongkan)`);
    polas.forEach(([k, v]) => { const t = S.templates.find(x => x.key === k); if (t) t.nomorPola = v; });
    const yearChanged = N.resetYear !== S.numbering.resetYear;
    S.numbering = N;
    save('Pengaturan nomor disimpan');
    if (yearChanged) loadCounters();
  };
  let counters = {};
  function counterYear() {
    const N = S.numbering;
    if (N.resetYear === 'hijriah') { const h = Formatter.hijri(Formatter.todayIso(), N.hijriOffset); if (h) return h.year; }
    return new Date().getFullYear();
  }
  async function loadCounters() {
    try { counters = await Store.getCounters(); } catch (e) { $('#counterList').innerHTML = `<p class="muted">Gagal memuat: ${escapeHtml(e.message)}</p>`; return; }
    const year = counterYear();
    $('#counterYear').textContent = `${Store.unitName(unit)} · tahun ${year}${S.numbering.resetYear === 'hijriah' ? ' H' : ''}`;
    // kode penghitung unit lain berawalan "pa." / "kom."; yang ditampilkan kode jenisnya saja
    const pre = Store.counterKode('', unit).replace(/UM$/, ''), other = /^[a-z0-9]+\./;
    const own = Object.keys(counters).filter(k => k.endsWith('|' + year)).map(k => k.split('|')[0])
      .filter(k => pre ? k.startsWith(pre) : !other.test(k)).map(k => k.slice(pre.length));
    const kodes = [...new Set(S.templates.map(t => t.kode).concat(own))];
    $('#counterList').innerHTML = `<table class="user-table"><thead><tr><th>Kode</th><th>Jenis surat</th><th style="width:120px">Nomor terakhir</th></tr></thead><tbody>
      ${kodes.map(k => `<tr><td><b>${escapeHtml(k)}</b></td><td>${escapeHtml(S.templates.filter(t => t.kode === k).map(t => t.label).join(', ') || '-')}</td>
        <td><input class="counter-input" type="number" min="0" step="1" data-kode="${escapeHtml(k)}" value="${Number(counters[Store.counterKode(k, unit) + '|' + year]) || 0}"></td></tr>`).join('')}
      </tbody></table>`;
  }
  $('#btnSaveCounters').onclick = async () => {
    const next = { ...counters }, year = counterYear();
    document.querySelectorAll('.counter-input').forEach(i => { next[Store.counterKode(i.dataset.kode, unit) + '|' + year] = Math.max(0, parseInt(i.value, 10) || 0); });
    try { await Store.setCounters(next); counters = next; toast('Nomor terakhir disimpan'); }
    catch (e) { toast('Gagal: ' + e.message); }
  };

  // ---------- Keamanan & data ----------
  $('#pinForm').onsubmit = e => {
    e.preventDefault();
    const old = $('#pOld').value, n1 = $('#pNew').value, n2 = $('#pNew2').value;
    if (!Store.checkPin(old)) return toast('PIN sekarang salah');
    if (n1.length < 4) return toast('PIN baru minimal 4 karakter');
    if (n1 !== n2) return toast('Ulangan PIN baru tidak sama');
    S.pinHash = Store.hashPin(n1); save('PIN admin diganti');
    e.target.reset();
  };
  function exportable() {
    const { pinHash, ...rest } = Store.packUnit(S); // PIN tidak ikut dibagikan; semua unit ikut
    return JSON.stringify({ app: 'ruangtulis', version: 1, ...rest }, null, 2);
  }
  $('#btnExportSettings').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportable()], { type: 'application/json' }));
    a.download = 'pengaturan-ruang-tulis.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Berkas pengaturan diunduh');
  };
  $('#btnCopySettings').onclick = async () => {
    try { await navigator.clipboard.writeText(exportable()); toast('Pengaturan disalin'); }
    catch { $('#importText').value = exportable(); $('#importText').select(); toast('Salin teks yang sudah dipilih di kotak impor'); }
  };
  $('#importFile').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => { $('#importText').value = t; toast('Berkas dimuat. Klik Impor untuk menerapkan.'); });
  };
  $('#btnImport').onclick = async () => {
    let data;
    try { data = JSON.parse($('#importText').value); } catch { return toast('Teks pengaturan tidak valid'); }
    if (!data || typeof data !== 'object' || (!data.formats && !data.templates && !data.kop)) return toast('Ini bukan berkas pengaturan Ruang Tulis');
    if ((data.version || 1) < 2) return toast('Berkas ini dari versi skripsi (lama) dan tidak cocok untuk surat');
    if (!(await askConfirm('Ganti pengaturan sekarang dengan hasil impor? PIN admin tetap sama.', 'Impor'))) return;
    const keepPin = S.pinHash;
    const next = Store.packUnit(S);
    if (Array.isArray(data.units)) next.units = data.units; // dibersihkan oleh Store.getSettings
    if (Array.isArray(data.formats)) next.formats = data.formats;
    if (data.defaultFormatId) next.defaultFormatId = String(data.defaultFormatId);
    if (typeof data.lockFormat === 'boolean') next.lockFormat = data.lockFormat;
    if (data.kop && typeof data.kop === 'object') next.kop = data.kop; // dibersihkan oleh Store.getSettings
    if (Array.isArray(data.templates)) next.templates = data.templates.filter(t => t && t.key).map(t => ({ ...t, key: slug(String(t.key)) }));
    if (Array.isArray(data.signers)) next.signers = data.signers;
    if (data.numbering && typeof data.numbering === 'object' && String(data.numbering.pattern || '').includes('{urut}')) next.numbering = data.numbering;
    S = { ...next, pinHash: keepPin };
    save('Pengaturan diimpor');
    selFormat = S.defaultFormatId; selTpl = S.templates[0].key;
    $('#importText').value = ''; $('#importFile').value = '';
    renderAll();
  };
  $('#btnResetAll').onclick = async () => {
    if (!(await askConfirm('Kembalikan semua pengaturan admin ke awal? Pedoman, jenis surat, kop, dan penanda tangan buatan sendiri akan hilang. Nomor terakhir tidak berubah. PIN tetap sama.', 'Kembalikan'))) return;
    const keepPin = S.pinHash;
    S = { ...Store.defaultSettings(), pinHash: keepPin };
    save('Pengaturan dikembalikan ke awal');
    selFormat = S.defaultFormatId; selTpl = S.templates[0].key;
    renderAll();
  };

  // ---------- Mode server: pengguna, kata sandi, pendaftaran ----------
  let users = [];
  async function loadUsers() {
    if (!SERVER) return;
    try { users = (await Store.api('GET', 'admin/users')).users; renderUsers(); }
    catch (e) { $('#userList').innerHTML = `<p class="muted">Gagal memuat: ${escapeHtml(e.message)}</p>`; }
  }
  function renderUsers() {
    const q = ($('#userSearch').value || '').toLowerCase();
    const list = users.filter(u => !q || [u.name, u.username, u.prodi].join(' ').toLowerCase().includes(q));
    $('#userCount').textContent = `${users.filter(u => u.role === 'mahasiswa').length} staf · ${users.filter(u => u.role === 'admin').length} admin`;
    $('#userList').innerHTML = list.length ? `<div class="scroll"><table class="user-table"><thead><tr>
        <th>Nama</th><th>Nama pengguna</th><th>Peran</th><th>Surat</th><th>Terakhir menulis</th><th></th></tr></thead><tbody>
      ${list.map(u => `<tr>
        <td><b>${escapeHtml(u.name || '-')}</b>${u.prodi ? `<small>${escapeHtml(u.prodi)}</small>` : ''}</td>
        <td>@${escapeHtml(u.username)}${u.id === Store.user.id ? ' <span class="badge">Anda</span>' : ''}</td>
        <td><span class="role ${u.role}">${u.role === 'admin' ? 'Admin' : 'Staf'}</span></td>
        <td>${u.docs}</td>
        <td>${u.lastEdit ? escapeHtml(timeAgo(u.lastEdit)) : '-'}</td>
        <td><button class="btn btn-sm" data-edit-user="${u.id}">Ubah</button></td>
      </tr>`).join('')}</tbody></table></div>` : '<p class="muted">Tidak ada pengguna yang cocok.</p>';
  }
  function openUserModal(u) {
    const f = $('#userForm');
    f.reset();
    $('#userModalTitle').textContent = u ? 'Ubah pengguna' : 'Tambah pengguna';
    f.dataset.id = u ? u.id : '';
    f.elements.username.value = u ? u.username : '';
    f.elements.username.disabled = !!u;
    f.elements.name.value = u ? u.name : '';
    f.elements.prodi.value = u ? u.prodi : '';
    f.elements.role.value = u ? u.role : 'mahasiswa';
    f.elements.password.required = !u;
    $('#userPassLabel').textContent = u ? 'Kata sandi baru (kosongkan bila tidak diganti)' : 'Kata sandi (min. 6 karakter)';
    $('#btnDelUser').hidden = !u || u.id === Store.user.id;
    $('#userModal').classList.add('open');
    (u ? f.elements.name : f.elements.username).focus();
  }
  if (SERVER) {
    $('#btnNewUser').onclick = () => openUserModal(null);
    $('#userSearch').oninput = renderUsers;
    $('#userList').onclick = e => {
      const id = e.target.closest('[data-edit-user]')?.dataset.editUser;
      if (id) openUserModal(users.find(u => String(u.id) === id));
    };
    $('#userModal').addEventListener('click', e => { if (e.target.id === 'userModal' || e.target.hasAttribute('data-close')) $('#userModal').classList.remove('open'); });
    $('#userForm').onsubmit = async e => {
      e.preventDefault();
      const f = e.target, id = f.dataset.id;
      const data = Object.fromEntries(new FormData(f));
      if (!data.password) delete data.password;
      try {
        if (id) await Store.api('PUT', 'admin/users/' + id, data);
        else { data.username = (data.username || '').trim().toLowerCase(); await Store.api('POST', 'admin/users', data); }
        $('#userModal').classList.remove('open');
        toast(id ? 'Pengguna diperbarui' : 'Pengguna ditambahkan');
        loadUsers();
      } catch (err) { toast(err.message); }
    };
    $('#btnDelUser').onclick = async () => {
      const id = $('#userForm').dataset.id, u = users.find(x => String(x.id) === id);
      if (!(await askConfirm(`Hapus akun @${u.username} beserta ${u.docs} suratnya? Tindakan ini tidak bisa dibatalkan.`))) return;
      try { await Store.api('DELETE', 'admin/users/' + id); $('#userModal').classList.remove('open'); toast('Pengguna dihapus'); loadUsers(); }
      catch (err) { toast(err.message); }
    };
    $('#passForm').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      if (f.elements.new.value !== f.elements.new2.value) return toast('Ulangan kata sandi baru tidak sama');
      try { await Store.api('POST', 'password', { old: f.elements.old.value, new: f.elements.new.value }); f.reset(); toast('Kata sandi diganti'); }
      catch (err) { toast(err.message); }
    };
    $('#allowRegistration').onchange = e => {
      S.allowRegistration = e.target.checked;
      save(S.allowRegistration ? 'Staf bisa mendaftar sendiri' : 'Pendaftaran ditutup: akun dibuat oleh admin');
    };
    // pengaturan lama dari browser (sebelum ada server)
    const old = Store.localSettings();
    if (!Store.hasServerSettings && old && (old.version || 1) >= 2) {
      $('#migrateBanner').hidden = false;
      $('#btnMigrate').onclick = () => {
        const { pinHash, ...rest } = old;
        S = { ...Store.getSettings(), ...rest };
        save('Pengaturan dari browser ini dipindahkan ke server');
        $('#migrateBanner').hidden = true;
        selFormat = S.defaultFormatId; selTpl = S.templates[0].key;
        renderAll();
      };
    }
  }

  function renderAll() {
    if (SERVER) $('#allowRegistration').checked = S.allowRegistration !== false;
    renderFormats(); loadFormatForm();
    renderTpls(); loadTplForm();
    loadInst();
    selSigner = S.signers[0] ? S.signers[0].id : null; editingNewSigner = !S.signers.length;
    renderSigners(); loadSignerForm();
    loadNum();
    route();
  }
  window.addEventListener('resize', () => { renderFormatPreview(); renderCoverPreview(); renderTplPreview(); });

  // ---------- Toolbar teks (seperti di workspace) untuk kolom-kolom admin ----------
  // full: isi baku & lampiran baku (paragraf, daftar, perataan, tabel, gambar, rincian, kalimat baku, huruf & spasi)
  // mini: kolom lain yang dicetak (tebal, miring, garis bawah, huruf, warna, ukuran teks terpilih); muncul saat kolom aktif
  function addToolbar(ta, full) {
    if (!ta || ta.dataset.tb) return;
    ta.dataset.tb = '1';
    const host = document.createElement('div');
    host.className = 'tb-host' + (full ? '' : ' tb-host-mini');
    ta.parentNode.insertBefore(host, ta);
    host.appendChild($(full ? '#tbFull' : '#tbMini').content.firstElementChild.cloneNode(true));
    host.appendChild(ta);
    const root = host.querySelector('.adm-tb');
    const getDoc = full ? () => tplHolder : () => ({ images: {}, style: {}, tanggal: Formatter.todayIso() });
    const tb = Toolbar.attach({ editor: ta, root, getDoc, toast, defaultAlign: () => 'justify' });
    StyleBar.attach({ root: root.querySelector('[data-sb-host]'), scopes: full ? ['sel', 'isi'] : ['sel'], getDoc,
      onChange: st => { tplHolder.style = st; fillSpacing(); renderTplPreview(); }, editor: ta, insertText: tb.insertText, toast, ignoreLock: true });
    // gambar baru lewat toolbar: pratinjau ikut diperbarui
    ta.addEventListener('input', () => { if (full) renderTplPreview(); });
  }
  addToolbar($('#tBody'), true);
  addToolbar($('#tLampIsi'), true);
  ['#tPerihal', '#tKepada', '#tTembusan', '#tSalamBuka', '#tSalamTutup', '#iAlamat', '#iKontak', '#sJabatan'].forEach(sel => addToolbar($(sel), false));

  // ---------- Atur langsung (di atas pratinjau): blok kanan, jarak paragraf ----------
  // (deklarasi fungsi: dipakai juga oleh pratinjau yang bisa tergambar sebelum bagian ini dijalankan)
  function fmtNum(v, d) { return String(Math.round(v * 100) / 100).replace('.', ',') + (d || ''); }
  function numField(n) { const v = parseFloat(String(tForm.elements[n].value).replace(',', '.')); return Number.isFinite(v) ? v : null; }
  function setDirty(on) { $('#qSave').hidden = !on; }
  function updateQuick() {
    const f = tplFmt();
    $('#qRs').value = fmtNum(numField('sl_rightStart') ?? Formatter.SIGN_DEF.rightStart, ' cm');
    $('#qBefore').value = fmtNum(numField('sx_before') ?? 0, ' pt');
    $('#qAfter').value = fmtNum(numField('sx_after') ?? f.gap, ' pt');
    const cl = $('#tplPreview .l-close-salam'), note = $('#qNote');
    const mode = cl && cl.dataset.fit;
    note.hidden = !(mode === 'abbr' || mode === 'shift');
    if (mode === 'abbr') note.textContent = `Nama kota disingkat menjadi "${cl.dataset.place}" agar sebaris dengan tanggal Hijriah.`;
    if (mode === 'shift') note.textContent = `Tanggal tidak muat di ${fmtNum(Number(cl.dataset.rs), ' cm')}, jadi hanya baris tanggal yang mulai di ${fmtNum(Number(cl.dataset.start), ' cm')}${cl.dataset.place ? ` (kota: "${cl.dataset.place}")` : ''}. Agar semua lurus, geser blok kanan ke ${fmtNum(Number(cl.dataset.start), ' cm')}.`;
  }
  $('#tplQuick').addEventListener('click', e => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const d = Number(b.dataset.d), f = tplFmt();
    if (b.dataset.q === 'rs') { setRightStart(rsVal() + d, true); setDirty(true); return; }
    const name = { before: 'sx_before', after: 'sx_after' }[b.dataset.q];
    const base = numField(name) ?? (b.dataset.q === 'after' ? f.gap : 0);
    const lim = [0, 72];
    tForm.elements[name].value = Math.round(Math.max(lim[0], Math.min(lim[1], base + d)) * 100) / 100;
    renderTplPreview(); setDirty(true);
  });
  $('#qSaveBtn').onclick = () => tForm.requestSubmit();
  tForm.addEventListener('input', () => setDirty(true));

  // ---------- Geser blok kanan (Kepada Yth., tanggal, pihak berwenang, tanda tangan kanan) ----------
  function rsInput() { return tForm.elements.sl_rightStart; }
  function rsVal() { const v = parseFloat(String(rsInput().value).replace(',', '.')); return Number.isFinite(v) ? v : Formatter.SIGN_DEF.rightStart; }
  function setRightStart(v, quiet) {
    v = Math.max(3, Math.min(14, Math.round(v * 10) / 10));
    rsInput().value = v; renderTplPreview();
    if (!quiet) toast(`Blok kanan mulai ${String(v).replace('.', ',')} cm dari margin kiri. Tekan Simpan Jenis Surat untuk menerapkan.`);
  }
  tForm.addEventListener('click', e => { const b = e.target.closest('[data-nudge]'); if (b) { setRightStart(rsVal() + Number(b.dataset.nudge)); setDirty(true); } });
  {
    const box = $('#tplPreview');
    let drag = null;
    box.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || !e.target.closest('.l-mto, .l-cr')) return;
      const pg = box.querySelector('.f-page'); if (!pg) return;
      drag = { x: e.clientX, v0: rsVal(), k: pg.getBoundingClientRect().width / pg.offsetWidth * 37.795, moved: false };
      box.setPointerCapture(e.pointerId); box.classList.add('dragging'); e.preventDefault();
    });
    box.addEventListener('pointermove', e => {
      if (!drag) return;
      const v = Math.max(3, Math.min(14, Math.round((drag.v0 + (e.clientX - drag.x) / drag.k) * 10) / 10));
      if (v !== rsVal()) { drag.moved = true; setRightStart(v, true); }
    });
    const end = () => { if (!drag) return; const moved = drag.moved; drag = null; box.classList.remove('dragging'); if (moved) { setRightStart(rsVal()); setDirty(true); } };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  }

  // ---------- Pratinjau besar (hanya dilihat) ----------
  const zoom = $('#zoomModal');
  function openZoom(src) {
    const sc = $(src + ' .scaler');
    if (!sc) return;
    const body = $('#zoomBody');
    body.innerHTML = '';
    const copy = sc.cloneNode(true);
    copy.style.transform = '';
    copy.querySelectorAll('[data-logo]').forEach(el => el.removeAttribute('data-logo'));
    body.appendChild(copy);
    zoom.classList.add('open');
    const page = copy.querySelector('.f-page');
    const scale = Math.min(1.1, (body.clientWidth - 32) / page.offsetWidth);
    copy.style.transformOrigin = 'top left';
    copy.style.transform = `scale(${scale})`;
    copy.style.marginLeft = Math.max(0, (body.clientWidth - 32 - page.offsetWidth * scale) / 2) + 'px';
    copy.style.marginBottom = (page.offsetHeight * (scale - 1)) + 'px';
    body.scrollTop = 0;
    zoom.querySelector('[data-close]').focus();
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-zoom]'); if (b) openZoom(b.dataset.zoom); });
  zoom.addEventListener('click', e => { if (e.target === zoom || e.target.closest('[data-close]')) zoom.classList.remove('open'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && zoom.classList.contains('open')) zoom.classList.remove('open'); });
  showApp();
});
