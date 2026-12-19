Store.ready(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const SESSION = 'ruangtulis.admin';
  let S = Store.getSettings();
  let selFormat = S.defaultFormatId;
  let selTpl = S.templates[0] && S.templates[0].key;
  let editingNewFormat = false, editingNewTpl = false;

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000);
  }
  function save(msg) {
    const r = Store.saveSettings(S);
    if (r && typeof r.then === 'function') {
      // mode server: tampilan langsung diperbarui, server menjawab menyusul
      r.then(() => { if (msg) toast(msg); }).catch(e => toast('Gagal menyimpan ke server: ' + e.message));
    } else if (!r) return toast('Gagal menyimpan: penyimpanan browser penuh');
    else if (msg) toast(msg);
    S = Store.getSettings();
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
  function route() {
    const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'format';
    $$('.tab').forEach(t => { t.hidden = t.dataset.tab !== tab; });
    $$('[data-tab-link]').forEach(a => a.classList.toggle('on', a.dataset.tabLink === tab));
    if (tab === 'format') renderFormatPreview();
    if (tab === 'templat') renderTplPreview();
    if (tab === 'sampul') renderCoverPreview();
    if (tab === 'nomor') { renderNumSample(); loadCounters(); }
    if (tab === 'pengguna') loadUsers();
  }
  window.addEventListener('hashchange', route);

  // Pratinjau halaman A4 yang diperkecil agar muat di kartu
  const SAMPLE_DOC = {
    kind: 'surat', layout: 'surat', typeLabel: 'Surat Undangan', kode: 'UND', nomor: '007/UND/INST/XII/2026',
    tanggal: Formatter.todayIso(), tempat: '', sifat: 'Biasa', lampiran: '-', perihal: 'Undangan Rapat Koordinasi',
    kepada: 'Bapak/Ibu Dosen dan Tenaga Kependidikan\ndi\nTempat', tembusan: 'Arsip', showKop: true,
    ttd: { jabatan: 'Dekan', nama: 'Nama Pejabat, S.T., M.T.', nip: '198001012005011001' },
    body: 'Dengan hormat,\n\nSehubungan dengan berakhirnya semester ganjil, kami mengundang Bapak/Ibu untuk hadir pada rapat koordinasi yang akan dilaksanakan pada:\n\nHari/Tanggal : Senin, 4 Januari 2027\nWaktu : 09.00 WIB s.d. selesai\nTempat : Ruang Rapat Lantai 2\nAcara : Evaluasi kegiatan akademik\n\nMengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat pada waktunya. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.',
  };
  function sampleDoc(extra) {
    const sig = S.signers[0];
    return { ...SAMPLE_DOC, tempat: S.kop.kota, ttd: sig ? { jabatan: sig.jabatan, nama: sig.nama, nip: sig.nip } : SAMPLE_DOC.ttd,
      nomor: Formatter.nomor(S.numbering.pattern, { urut: 7, kode: 'UND', instansi: S.kop.instansi, iso: Formatter.todayIso(), digits: Number(S.numbering.digits) || 3 }), ...extra };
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
  $('#aFont').innerHTML = Object.keys(Formatter.FONT_STACK).map(n => `<option>${escapeHtml(n)}</option>`).join('');
  const fForm = $('#formatForm');

  function currentFormat() { return S.formats.find(f => f.id === selFormat); }

  function renderFormats() {
    $('#lockFormat').checked = !!S.lockFormat;
    $('.lock-card').classList.toggle('on', !!S.lockFormat);
    const def = S.formats.find(f => f.id === S.defaultFormatId);
    $('#lockText').innerHTML = S.lockFormat
      ? `Semua surat memakai pedoman <b>${escapeHtml(def ? def.name : '')}</b>. Pengguna tidak bisa mengubah format.`
      : 'Pengguna masih bisa mengubah format suratnya sendiri. Pedoman berlabel <b>Standar</b> dipakai untuk surat baru.';

    $('#formatList').innerHTML = S.formats.map(f => `
      <div class="item ${f.id === selFormat && !editingNewFormat ? 'sel' : ''}" data-fid="${escapeHtml(f.id)}">
        <div class="grow"><b>${escapeHtml(f.name)}</b><small>${escapeHtml(Formatter.describe(f))}</small></div>
        ${f.id === S.defaultFormatId ? '<span class="badge">Standar</span>' : `<button type="button" class="btn btn-sm" data-act="default" title="Pakai untuk surat baru">Jadikan standar</button>`}
        <span class="item-actions"><button type="button" class="icon-btn" data-act="dup" title="Duplikat">⧉</button>
        <button type="button" class="icon-btn" data-act="del" title="Hapus">✕</button></span>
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
    if (act === 'default') { S.defaultFormatId = id; save(`"${f.name}" jadi standar surat baru`); }
    else if (act === 'dup') {
      const copy = { ...f, id: Store.uid(), name: f.name + ' (salinan)' };
      S.formats.push(copy); selFormat = copy.id; editingNewFormat = false; save('Pedoman diduplikat');
    } else if (act === 'del') {
      if (S.formats.length === 1) return toast('Minimal harus ada satu pedoman');
      if (!(await askConfirm(`Hapus pedoman "${f.name}"? Surat yang sudah ada tidak berubah.`))) return;
      S.formats = S.formats.filter(x => x.id !== id);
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
      save(S.lockFormat && selFormat === S.defaultFormatId ? 'Disimpan. Semua surat langsung memakai format ini.' : 'Pedoman disimpan');
    }
    renderFormats(); loadFormatForm();
  };
  $('#btnApplyAll').onclick = async () => {
    const f = currentFormat(); if (!f) return;
    if (SERVER) {
      if (!(await askConfirm(`Timpa format SEMUA surat milik semua pengguna dengan pedoman "${f.name}"? Isi surat tidak berubah.`, 'Terapkan'))) return;
      try { const n = await Store.applyFormatToAll(Store.pickFormat(f)); toast(`Format ${n} surat diperbarui`); }
      catch (e) { toast('Gagal: ' + e.message); }
      return;
    }
    const n = Store.all().length;
    if (!n) return toast('Belum ada surat');
    if (!(await askConfirm(`Timpa format ${n} surat dengan pedoman "${f.name}"? Isi surat tidak berubah.`, 'Terapkan'))) return;
    Store.applyFormatToAll(Store.pickFormat(f));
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
  function tplDraft() {
    const e = tForm.elements;
    return { label: e.label.value.trim(), kode: e.kode.value.trim().toUpperCase(), desc: e.desc.value.trim(), layout: e.layout.value,
      judul: e.judul.value.trim().toUpperCase(), perihal: e.perihal.value.trim(), kepada: e.kepada.value, body: e.body.value };
  }
  function renderTpls() {
    $('#tplList').innerHTML = S.templates.map(t => `
      <div class="item ${t.key === selTpl && !editingNewTpl ? 'sel' : ''}" data-tkey="${escapeHtml(t.key)}">
        <div class="grow"><b>${escapeHtml(t.label)}</b><small>${escapeHtml(t.kode)} · ${t.layout === 'naskah' ? 'naskah berjudul' : 'surat dinas'}${t.desc ? ' · ' + escapeHtml(t.desc) : ''}</small></div>
      </div>`).join('');
  }
  function syncTplLayout() {
    const lay = tForm.elements.layout.value;
    tForm.querySelectorAll('[data-tl]').forEach(el => { el.hidden = el.dataset.tl !== lay; });
  }
  function loadTplForm() {
    const t = editingNewTpl ? { label: '', kode: '', desc: '', layout: 'surat', judul: '', perihal: '', kepada: 'Bapak/Ibu ...\ndi\nTempat', body: 'Dengan hormat,\n\n...\n\nDemikian surat ini kami sampaikan. Atas perhatiannya, kami ucapkan terima kasih.' } : S.templates.find(x => x.key === selTpl);
    if (!t) return;
    $('#tplFormTitle').textContent = editingNewTpl ? 'Jenis surat baru' : 'Ubah jenis surat';
    ['label', 'kode', 'desc', 'layout', 'judul', 'perihal', 'kepada', 'body'].forEach(k => { tForm.elements[k].value = t[k] || ''; });
    $('#btnDelTpl').hidden = editingNewTpl;
    syncTplLayout(); renderTplPreview();
  }
  function renderTplPreview() {
    if ($('[data-tab="templat"]').hidden) return;
    const t = tplDraft();
    const doc = sampleDoc({ layout: t.layout, typeLabel: t.label, judul: t.judul || t.label, perihal: t.perihal, kepada: t.kepada, body: t.body,
      nomor: Formatter.nomor(S.numbering.pattern, { urut: 1, kode: t.kode || 'UM', instansi: S.kop.instansi, iso: Formatter.todayIso(), digits: Number(S.numbering.digits) || 3 }) });
    renderPage('#tplPreview', Formatter.render(doc, { settings: S }), Store.defaultFormat());
  }
  tForm.addEventListener('input', renderTplPreview);
  tForm.elements.layout.addEventListener('change', () => { syncTplLayout(); renderTplPreview(); });
  $('#tplList').onclick = e => {
    const it = e.target.closest('[data-tkey]'); if (!it) return;
    selTpl = it.dataset.tkey; editingNewTpl = false; renderTpls(); loadTplForm();
  };
  $('#btnNewTpl').onclick = () => { editingNewTpl = true; renderTpls(); loadTplForm(); tForm.elements.label.focus(); };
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
      S.templates[i] = { key: selTpl, ...data };
    }
    save('Jenis surat disimpan. Berlaku untuk surat baru.');
    renderTpls(); loadTplForm();
  };
  $('#btnDelTpl').onclick = async () => {
    if (S.templates.length === 1) return toast('Minimal harus ada satu jenis surat');
    const t = S.templates.find(x => x.key === selTpl);
    if (!(await askConfirm(`Hapus jenis "${t.label}"? Surat yang sudah dibuat tidak berubah.`))) return;
    S.templates = S.templates.filter(x => x.key !== selTpl);
    selTpl = S.templates[0].key; save('Jenis surat dihapus'); renderTpls(); loadTplForm();
  };
  $('#btnResetTpl').onclick = async () => {
    if (!(await askConfirm('Kembalikan semua jenis surat ke bawaan? Jenis buatan sendiri akan hilang.', 'Kembalikan'))) return;
    S.templates = Store.builtinTemplates(); selTpl = S.templates[0].key; editingNewTpl = false;
    save('Jenis surat dikembalikan ke bawaan'); renderTpls(); loadTplForm();
  };

  // ---------- Kop surat ----------
  const iForm = $('#instForm');
  let pendingLogo = null; // null = tidak berubah
  const KOP_FIELDS = ['lines', 'alamat', 'kontak', 'kota', 'instansi'];
  function loadInst() {
    KOP_FIELDS.forEach(k => { iForm.elements[k].value = S.kop[k] || ''; });
    pendingLogo = null;
    showLogo(S.kop.logo);
  }
  function showLogo(src) {
    $('#logoBox').innerHTML = src ? `<img src="${src}" alt="Logo">` : 'Belum ada logo';
  }
  function kopDraft() {
    const k = {};
    KOP_FIELDS.forEach(f => { k[f] = iForm.elements[f].value.trim(); });
    k.logo = pendingLogo !== null ? pendingLogo : S.kop.logo;
    return k;
  }
  function renderCoverPreview() {
    if ($('[data-tab="sampul"]').hidden) return;
    const kop = kopDraft();
    renderPage('#coverPreview', Formatter.render(sampleDoc({ tempat: kop.kota }), { settings: { ...S, kop } }), Store.defaultFormat());
  }
  iForm.addEventListener('input', renderCoverPreview);
  $('#iLogo').onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast('Gunakan gambar PNG, JPG, atau WebP');
    const img = new Image();
    img.onload = () => {
      const max = 400, r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      pendingLogo = c.toDataURL('image/png');
      URL.revokeObjectURL(img.src);
      showLogo(pendingLogo); renderCoverPreview();
    };
    img.onerror = () => toast('Gambar tidak bisa dibaca');
    img.src = URL.createObjectURL(file);
  };
  $('#btnRemoveLogo').onclick = () => { pendingLogo = ''; $('#iLogo').value = ''; showLogo(''); renderCoverPreview(); };
  iForm.onsubmit = e => {
    e.preventDefault();
    S.kop = kopDraft();
    save('Kop surat disimpan');
    loadInst(); renderCoverPreview();
  };

  // ---------- Penanda tangan ----------
  const sForm = $('#signerForm');
  let selSigner = S.signers[0] ? S.signers[0].id : null, editingNewSigner = !S.signers.length;
  function renderSigners() {
    $('#signerList').innerHTML = S.signers.length ? S.signers.map((x, i) => `
      <div class="item ${x.id === selSigner && !editingNewSigner ? 'sel' : ''}" data-sid="${escapeHtml(x.id)}">
        <div class="grow"><b>${escapeHtml(x.nama || '-')}</b><small>${escapeHtml(x.jabatan.replace(/\n/g, ' '))}${x.nip ? ' · ' + escapeHtml(x.nip) : ''}</small></div>
        <span class="item-actions"><button type="button" class="icon-btn" data-act="up" data-i="${i}" title="Naikkan">↑</button></span>
      </div>`).join('') : '<p class="muted">Belum ada penanda tangan.</p>';
  }
  function loadSignerForm() {
    const x = editingNewSigner ? { jabatan: '', nama: '', nip: '' } : S.signers.find(y => y.id === selSigner);
    if (!x) { editingNewSigner = true; return loadSignerForm(); }
    $('#signerFormTitle').textContent = editingNewSigner ? 'Penanda tangan baru' : 'Ubah penanda tangan';
    ['jabatan', 'nama', 'nip'].forEach(k => { sForm.elements[k].value = x[k] || ''; });
    $('#btnDelSigner').hidden = editingNewSigner;
  }
  $('#signerList').onclick = e => {
    const up = e.target.closest('[data-act="up"]');
    if (up) {
      const i = +up.dataset.i; if (i > 0) { [S.signers[i - 1], S.signers[i]] = [S.signers[i], S.signers[i - 1]]; save('Urutan diubah'); }
      return renderSigners();
    }
    const it = e.target.closest('[data-sid]'); if (!it) return;
    selSigner = it.dataset.sid; editingNewSigner = false; renderSigners(); loadSignerForm();
  };
  $('#btnNewSigner').onclick = () => { editingNewSigner = true; renderSigners(); loadSignerForm(); sForm.elements.jabatan.focus(); };
  $('#btnCancelSigner').onclick = () => { editingNewSigner = !S.signers.length; renderSigners(); loadSignerForm(); };
  sForm.onsubmit = e => {
    e.preventDefault();
    const data = { jabatan: sForm.elements.jabatan.value.trim(), nama: sForm.elements.nama.value.trim(), nip: sForm.elements.nip.value.trim() };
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
  function loadNum() { nForm.elements.pattern.value = S.numbering.pattern; nForm.elements.digits.value = String(S.numbering.digits || 3); renderNumSample(); }
  function renderNumSample() {
    const t = S.templates[0] || { kode: 'UND' };
    $('#numSample').textContent = Formatter.nomor(nForm.elements.pattern.value, { urut: 7, kode: t.kode, instansi: S.kop.instansi, iso: Formatter.todayIso(), digits: +nForm.elements.digits.value });
  }
  nForm.addEventListener('input', renderNumSample);
  nForm.addEventListener('change', renderNumSample);
  nForm.onsubmit = e => {
    e.preventDefault();
    const pattern = nForm.elements.pattern.value.trim();
    if (!pattern.includes('{urut}')) return toast('Pola harus memuat {urut}');
    S.numbering = { pattern, digits: +nForm.elements.digits.value || 3 };
    save('Pola nomor disimpan');
  };
  let counters = {};
  const year = new Date().getFullYear();
  async function loadCounters() {
    try { counters = await Store.getCounters(); } catch (e) { $('#counterList').innerHTML = `<p class="muted">Gagal memuat: ${escapeHtml(e.message)}</p>`; return; }
    $('#counterYear').textContent = 'tahun ' + year;
    const kodes = [...new Set(S.templates.map(t => t.kode).concat(Object.keys(counters).filter(k => k.endsWith('|' + year)).map(k => k.split('|')[0])))];
    $('#counterList').innerHTML = `<table class="user-table"><thead><tr><th>Kode</th><th>Jenis surat</th><th style="width:120px">Nomor terakhir</th></tr></thead><tbody>
      ${kodes.map(k => `<tr><td><b>${escapeHtml(k)}</b></td><td>${escapeHtml(S.templates.filter(t => t.kode === k).map(t => t.label).join(', ') || '-')}</td>
        <td><input class="counter-input" type="number" min="0" step="1" data-kode="${escapeHtml(k)}" value="${Number(counters[k + '|' + year]) || 0}"></td></tr>`).join('')}
      </tbody></table>`;
  }
  $('#btnSaveCounters').onclick = async () => {
    const next = { ...counters };
    document.querySelectorAll('.counter-input').forEach(i => { next[i.dataset.kode + '|' + year] = Math.max(0, parseInt(i.value, 10) || 0); });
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
    const { pinHash, ...rest } = S; // PIN tidak ikut dibagikan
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
    const next = { ...S };
    if (Array.isArray(data.formats)) next.formats = data.formats;
    if (data.defaultFormatId) next.defaultFormatId = String(data.defaultFormatId);
    if (typeof data.lockFormat === 'boolean') next.lockFormat = data.lockFormat;
    if (data.kop && typeof data.kop === 'object') next.kop = {
      lines: String(data.kop.lines || ''), alamat: String(data.kop.alamat || ''), kontak: String(data.kop.kontak || ''),
      kota: String(data.kop.kota || ''), instansi: String(data.kop.instansi || ''),
      logo: /^data:image\/(png|jpe?g|gif|webp);base64,/.test(data.kop.logo || '') ? data.kop.logo : '',
    };
    if (Array.isArray(data.templates)) next.templates = data.templates.filter(t => t && t.key).map(t => ({ ...t, key: slug(String(t.key)) }));
    if (Array.isArray(data.signers)) next.signers = data.signers;
    if (data.numbering && typeof data.numbering === 'object' && String(data.numbering.pattern || '').includes('{urut}')) next.numbering = data.numbering;
    S = { ...next, pinHash: keepPin };
    save('Pengaturan diimpor');
    S = Store.getSettings();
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
    const list = users.filter(u => !q || [u.name, u.username, u.nim, u.prodi].join(' ').toLowerCase().includes(q));
    $('#userCount').textContent = `${users.filter(u => u.role === 'mahasiswa').length} staf · ${users.filter(u => u.role === 'admin').length} admin`;
    $('#userList').innerHTML = list.length ? `<div class="scroll"><table class="user-table"><thead><tr>
        <th>Nama</th><th>Nama pengguna</th><th>NIP</th><th>Peran</th><th>Surat</th><th>Terakhir menulis</th><th></th></tr></thead><tbody>
      ${list.map(u => `<tr>
        <td><b>${escapeHtml(u.name || '-')}</b>${u.prodi ? `<small>${escapeHtml(u.prodi)}</small>` : ''}</td>
        <td>@${escapeHtml(u.username)}${u.id === Store.user.id ? ' <span class="badge">Anda</span>' : ''}</td>
        <td>${escapeHtml(u.nim || '-')}</td>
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
    f.elements.nim.value = u ? u.nim : '';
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
        S = Store.getSettings();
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
  showApp();
});
