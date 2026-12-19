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
  const TABS = Store.mode === 'server' ? ['format', 'templat', 'sampul', 'pengguna', 'keamanan'] : ['format', 'templat', 'sampul', 'keamanan'];
  function route() {
    const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'format';
    $$('.tab').forEach(t => { t.hidden = t.dataset.tab !== tab; });
    $$('[data-tab-link]').forEach(a => a.classList.toggle('on', a.dataset.tabLink === tab));
    if (tab === 'format') renderFormatPreview();
    if (tab === 'sampul') renderCoverPreview();
    if (tab === 'pengguna') loadUsers();
  }
  window.addEventListener('hashchange', route);

  // Pratinjau halaman A4 yang diperkecil agar muat di kartu
  const SAMPLE_DOC = {
    title: 'Sistem Monitoring Kualitas Air Berbasis IoT', typeLabel: 'Skripsi',
    author: 'Nama Mahasiswa', nim: '2021000001', prodi: 'Teknik Informatika', advisor: 'Nama Dosen Pembimbing',
    year: String(new Date().getFullYear()), references: [],
    chapters: [{ title: 'PENDAHULUAN', body: '## Latar Belakang\n\nKualitas air merupakan faktor penting bagi kesehatan masyarakat. Pemantauan secara manual membutuhkan waktu dan biaya yang besar, sehingga diperlukan sistem yang bekerja otomatis dan terus-menerus.\n\nPenelitian ini mengusulkan sistem pemantauan berbasis sensor yang mengirim data secara berkala ke server untuk dianalisis.\n\n## Rumusan Masalah\n\n1. Bagaimana merancang sistem pemantauan kualitas air?\n2. Seberapa akurat hasil pengukuran sensor?\n\n## Tujuan Penelitian\n\nMerancang dan menguji sistem pemantauan kualitas air yang murah dan mudah dipasang.' }],
  };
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
      ? `Semua dokumen memakai pedoman <b>${escapeHtml(def ? def.name : '')}</b>. Mahasiswa tidak bisa mengubah format.`
      : 'Mahasiswa masih bisa mengubah format dokumennya sendiri. Pedoman berlabel <b>Standar</b> dipakai untuk dokumen baru.';

    $('#formatList').innerHTML = S.formats.map(f => `
      <div class="item ${f.id === selFormat && !editingNewFormat ? 'sel' : ''}" data-fid="${escapeHtml(f.id)}">
        <div class="grow"><b>${escapeHtml(f.name)}</b><small>${escapeHtml(Formatter.describe(f))}</small></div>
        ${f.id === S.defaultFormatId ? '<span class="badge">Standar</span>' : `<button type="button" class="btn btn-sm" data-act="default" title="Pakai untuk dokumen baru">Jadikan standar</button>`}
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
    renderPage('#formatPreview', Formatter.render(SAMPLE_DOC, { withCover: false }), f);
  }
  fForm.addEventListener('input', renderFormatPreview);
  fForm.addEventListener('change', renderFormatPreview);

  $('#formatList').addEventListener('click', async e => {
    const item = e.target.closest('[data-fid]'); if (!item) return;
    const id = item.dataset.fid;
    const act = e.target.closest('[data-act]')?.dataset.act;
    const f = S.formats.find(x => x.id === id);
    if (act === 'default') { S.defaultFormatId = id; save(`"${f.name}" jadi standar dokumen baru`); }
    else if (act === 'dup') {
      const copy = { ...f, id: Store.uid(), name: f.name + ' (salinan)' };
      S.formats.push(copy); selFormat = copy.id; editingNewFormat = false; save('Pedoman diduplikat');
    } else if (act === 'del') {
      if (S.formats.length === 1) return toast('Minimal harus ada satu pedoman');
      if (!(await askConfirm(`Hapus pedoman "${f.name}"? Dokumen yang sudah ada tidak berubah.`))) return;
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
      save(S.lockFormat && selFormat === S.defaultFormatId ? 'Disimpan. Semua dokumen langsung memakai format ini.' : 'Pedoman disimpan');
    }
    renderFormats(); loadFormatForm();
  };
  $('#btnApplyAll').onclick = async () => {
    const f = currentFormat(); if (!f) return;
    if (SERVER) {
      if (!(await askConfirm(`Timpa format SEMUA dokumen milik semua pengguna dengan pedoman "${f.name}"? Isi tulisan tidak berubah.`, 'Terapkan'))) return;
      try { const n = await Store.applyFormatToAll(Store.pickFormat(f)); toast(`Format ${n} dokumen diperbarui`); }
      catch (e) { toast('Gagal: ' + e.message); }
      return;
    }
    const n = Store.all().length;
    if (!n) return toast('Belum ada dokumen');
    if (!(await askConfirm(`Timpa format ${n} dokumen dengan pedoman "${f.name}"? Isi tulisan tidak berubah.`, 'Terapkan'))) return;
    Store.applyFormatToAll(Store.pickFormat(f));
    toast(`Format ${n} dokumen diperbarui`);
  };
  $('#lockFormat').onchange = e => {
    S.lockFormat = e.target.checked;
    save(S.lockFormat ? 'Format dikunci untuk mahasiswa' : 'Kunci format dibuka');
    renderFormats();
  };

  // ---------- Templat ----------
  const tForm = $('#tplForm');
  function tplToText(t) {
    return t.chapters.map(c => {
      const subs = (c.body || '').split('\n').filter(l => /^#{2,3}\s+/.test(l)).map(l => l.trim());
      return [c.title, ...subs].join('\n');
    }).join('\n\n');
  }
  function textToChapters(text) {
    const chapters = [];
    text.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
      if (/^#{2,3}\s+/.test(l)) {
        if (!chapters.length) chapters.push({ title: 'BAB BARU', subs: [] });
        chapters[chapters.length - 1].subs.push(l.replace(/^(#{2,3})\s+/, '$1 '));
      } else chapters.push({ title: l.toUpperCase(), subs: [] });
    });
    return chapters.map(c => ({ title: c.title, body: c.subs.length ? c.subs.join('\n\n\n') + '\n\n' : '' }));
  }
  function slug(s) { return (s || 'templat').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'templat'; }

  function renderTpls() {
    $('#tplList').innerHTML = S.templates.map(t => `
      <div class="item ${t.key === selTpl && !editingNewTpl ? 'sel' : ''}" data-tkey="${escapeHtml(t.key)}">
        <div class="grow"><b>${escapeHtml(t.label)}</b><small>${t.chapters.length} bab${t.desc ? ' · ' + escapeHtml(t.desc) : ''}</small></div>
      </div>`).join('');
  }
  function loadTplForm() {
    const t = editingNewTpl ? { label: '', desc: '', chapters: [{ title: 'PENDAHULUAN', body: '## Latar Belakang\n\n' }] } : S.templates.find(x => x.key === selTpl);
    if (!t) return;
    $('#tplFormTitle').textContent = editingNewTpl ? 'Templat baru' : 'Ubah templat';
    tForm.elements.label.value = t.label;
    tForm.elements.desc.value = t.desc || '';
    tForm.elements.structure.value = tplToText(t);
    $('#btnDelTpl').hidden = editingNewTpl;
    renderTplOutline();
  }
  function renderTplOutline() {
    const ch = textToChapters(tForm.elements.structure.value);
    $('#tplOutline').innerHTML = ch.length
      ? 'Hasil: ' + ch.map((c, i) => `<b>BAB ${Formatter.ROMAN[i + 1] || i + 1}</b> ${escapeHtml(c.title)}`).join(' · ')
      : 'Belum ada bab.';
  }
  tForm.elements.structure.addEventListener('input', renderTplOutline);
  $('#tplList').onclick = e => {
    const it = e.target.closest('[data-tkey]'); if (!it) return;
    selTpl = it.dataset.tkey; editingNewTpl = false; renderTpls(); loadTplForm();
  };
  $('#btnNewTpl').onclick = () => { editingNewTpl = true; renderTpls(); loadTplForm(); tForm.elements.label.focus(); };
  $('#btnCancelTpl').onclick = () => { editingNewTpl = false; renderTpls(); loadTplForm(); };
  tForm.onsubmit = e => {
    e.preventDefault();
    const label = tForm.elements.label.value.trim();
    const chapters = textToChapters(tForm.elements.structure.value);
    if (!chapters.length) return toast('Isi minimal satu judul bab');
    const data = { label, desc: tForm.elements.desc.value.trim(), chapters };
    if (editingNewTpl) {
      let key = slug(label); while (S.templates.some(t => t.key === key)) key += '-2';
      S.templates.push({ key, ...data }); selTpl = key; editingNewTpl = false;
    } else {
      const i = S.templates.findIndex(t => t.key === selTpl);
      S.templates[i] = { key: selTpl, ...data };
    }
    save('Templat disimpan. Berlaku untuk dokumen baru.');
    renderTpls(); loadTplForm();
  };
  $('#btnDelTpl').onclick = async () => {
    if (S.templates.length === 1) return toast('Minimal harus ada satu templat');
    const t = S.templates.find(x => x.key === selTpl);
    if (!(await askConfirm(`Hapus templat "${t.label}"? Dokumen yang sudah dibuat tidak berubah.`))) return;
    S.templates = S.templates.filter(x => x.key !== selTpl);
    selTpl = S.templates[0].key; save('Templat dihapus'); renderTpls(); loadTplForm();
  };
  $('#btnResetTpl').onclick = async () => {
    if (!(await askConfirm('Kembalikan semua templat ke bawaan? Templat buatan sendiri akan hilang.', 'Kembalikan'))) return;
    S.templates = Store.builtinTemplates(); selTpl = S.templates[0].key; editingNewTpl = false;
    save('Templat dikembalikan ke bawaan'); renderTpls(); loadTplForm();
  };

  // ---------- Sampul & institusi ----------
  const iForm = $('#instForm');
  let pendingLogo = null; // null = tidak berubah
  function loadInst() {
    iForm.elements.university.value = S.institution.university || '';
    iForm.elements.faculty.value = S.institution.faculty || '';
    pendingLogo = null;
    showLogo(S.institution.logo);
  }
  function showLogo(src) {
    $('#logoBox').innerHTML = src ? `<img src="${src}" alt="Logo">` : 'Belum ada logo';
  }
  function instDraft() {
    return {
      university: iForm.elements.university.value.trim(),
      faculty: iForm.elements.faculty.value.trim(),
      logo: pendingLogo !== null ? pendingLogo : S.institution.logo,
    };
  }
  function renderCoverPreview() {
    if ($('[data-tab="sampul"]').hidden) return;
    // pakai data draf supaya perubahan langsung terlihat sebelum disimpan
    const one = { ...SAMPLE_DOC, chapters: [] };
    renderPage('#coverPreview', Formatter.render(one, { institution: instDraft() }), Store.defaultFormat());
  }
  iForm.addEventListener('input', renderCoverPreview);
  $('#iLogo').onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast('Gunakan gambar PNG, JPG, atau WebP');
    const img = new Image();
    img.onload = () => {
      // perkecil agar muat di penyimpanan browser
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
    S.institution = instDraft();
    save('Data sampul disimpan');
    loadInst(); renderCoverPreview();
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
    if (!data || typeof data !== 'object' || (!data.formats && !data.templates && !data.institution)) return toast('Ini bukan berkas pengaturan Ruang Tulis');
    if (!(await askConfirm('Ganti pengaturan sekarang dengan hasil impor? PIN admin tetap sama.', 'Impor'))) return;
    const keepPin = S.pinHash;
    const next = { ...S };
    if (Array.isArray(data.formats)) next.formats = data.formats;
    if (data.defaultFormatId) next.defaultFormatId = String(data.defaultFormatId);
    if (typeof data.lockFormat === 'boolean') next.lockFormat = data.lockFormat;
    if (data.institution && typeof data.institution === 'object') next.institution = {
      university: String(data.institution.university || ''), faculty: String(data.institution.faculty || ''),
      logo: /^data:image\/(png|jpe?g|gif|webp);base64,/.test(data.institution.logo || '') ? data.institution.logo : '',
    };
    if (Array.isArray(data.templates)) next.templates = data.templates
      .filter(t => t && t.key && Array.isArray(t.chapters))
      .map(t => ({ key: slug(String(t.key)), label: String(t.label || t.key), desc: String(t.desc || ''),
        chapters: t.chapters.map(c => ({ title: String(c.title || 'BAB'), body: String(c.body || '') })) }));
    S = { ...next, pinHash: keepPin };
    save('Pengaturan diimpor');
    S = Store.getSettings();
    selFormat = S.defaultFormatId; selTpl = S.templates[0].key;
    $('#importText').value = ''; $('#importFile').value = '';
    renderAll();
  };
  $('#btnResetAll').onclick = async () => {
    if (!(await askConfirm('Kembalikan semua pengaturan admin ke awal? Pedoman, templat, dan sampul buatan sendiri akan hilang. PIN tetap sama.', 'Kembalikan'))) return;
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
    $('#userCount').textContent = `${users.filter(u => u.role === 'mahasiswa').length} mahasiswa · ${users.filter(u => u.role === 'admin').length} admin`;
    $('#userList').innerHTML = list.length ? `<div class="scroll"><table class="user-table"><thead><tr>
        <th>Nama</th><th>Nama pengguna</th><th>NIM</th><th>Peran</th><th>Dokumen</th><th>Terakhir menulis</th><th></th></tr></thead><tbody>
      ${list.map(u => `<tr>
        <td><b>${escapeHtml(u.name || '-')}</b>${u.prodi ? `<small>${escapeHtml(u.prodi)}</small>` : ''}</td>
        <td>@${escapeHtml(u.username)}${u.id === Store.user.id ? ' <span class="badge">Anda</span>' : ''}</td>
        <td>${escapeHtml(u.nim || '-')}</td>
        <td><span class="role ${u.role}">${u.role === 'admin' ? 'Admin' : 'Mahasiswa'}</span></td>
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
      if (!(await askConfirm(`Hapus akun @${u.username} beserta ${u.docs} dokumennya? Tindakan ini tidak bisa dibatalkan.`))) return;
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
      save(S.allowRegistration ? 'Mahasiswa bisa mendaftar sendiri' : 'Pendaftaran ditutup: akun dibuat oleh admin');
    };
    // pengaturan lama dari browser (sebelum ada server)
    const old = Store.localSettings();
    if (!Store.hasServerSettings && old) {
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
    route();
  }
  window.addEventListener('resize', () => { renderFormatPreview(); renderCoverPreview(); });
  showApp();
});
