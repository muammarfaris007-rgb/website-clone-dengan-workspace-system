// Penyimpanan data: server (bila dijalankan dengan server.py) atau localStorage browser
const Store = (() => {
  const KEY = 'ruangtulis.docs.v1';

  // ---------- Mode server ----------
  let mode = 'local';          // 'local' | 'server'
  let user = null;             // pengguna yang masuk (mode server)
  let status = null;           // jawaban /api/status
  let docsCache = [];          // dokumen milik pengguna (mode server)
  let settingsCache = null;    // pengaturan admin dari server
  const pending = new Map();   // id dokumen -> timer simpan
  let inflight = 0;

  function emitSync(state, message) {
    window.dispatchEvent(new CustomEvent('store:sync', { detail: { state, message } }));
  }
  async function api(method, path, body, opts = {}) {
    const res = await fetch('/api/' + path, {
      method, credentials: 'same-origin', keepalive: !!opts.keepalive,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'RuangTulis' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (res.status === 401 && !opts.allow401) { goLogin(); }
    if (!res.ok) { const e = new Error(data.error || 'Gagal menghubungi server'); e.status = res.status; throw e; }
    return data;
  }
  function onLoginPage() { return /login\.html$/.test(location.pathname); }
  function goLogin() {
    if (onLoginPage()) return;
    const next = location.pathname.split('/').pop() + location.search + location.hash;
    location.replace('login.html?next=' + encodeURIComponent(next || 'index.html'));
  }

  // Dipanggil sekali sebelum halaman berjalan
  async function init() {
    if (location.protocol.startsWith('http')) {
      try {
        const r = await fetch('/api/status', { credentials: 'same-origin', cache: 'no-store' });
        const st = r.ok ? await r.json() : null;
        if (st && st.server) { mode = 'server'; status = st; user = st.user; }
      } catch {}
    }
    if (mode !== 'server') return;
    if (!user) { goLogin(); return new Promise(() => {}); } // berhenti: sedang pindah ke login
    const [s, d] = await Promise.all([api('GET', 'settings'), api('GET', 'documents')]);
    settingsCache = s.settings || null;
    docsCache = d.documents || [];
  }
  // Ambil ulang pengaturan admin dari server (workspace yang sedang terbuka ikut berubah). true bila berubah.
  async function reloadSettings() {
    if (mode !== 'server') return false;
    const s = await api('GET', 'settings');
    const next = s.settings || null;
    if (JSON.stringify(next) === JSON.stringify(settingsCache)) return false;
    settingsCache = next;
    return true;
  }
  function ready(fn) {
    init().then(fn).catch(err => {
      console.error(err);
      document.body.insertAdjacentHTML('afterbegin', `<div style="background:#c23b3b;color:#fff;padding:10px 16px">Gagal memuat data dari server: ${escapeHtml(err.message)}. Muat ulang halaman.</div>`);
    });
  }

  function putDoc(doc, keepalive) {
    inflight++; emitSync('saving');
    return api('PUT', 'documents/' + doc.id, { document: doc }, { keepalive })
      .then(() => { inflight--; if (!inflight && !pending.size) emitSync('saved'); })
      .catch(e => { inflight--; emitSync('error', e.message); throw e; });
  }
  function queuePut(doc) {
    clearTimeout(pending.get(doc.id));
    emitSync('saving');
    pending.set(doc.id, setTimeout(() => { pending.delete(doc.id); putDoc(doc).catch(() => {}); }, 800));
  }
  function flush(keepalive) {
    for (const [id, t] of pending) {
      clearTimeout(t); pending.delete(id);
      const doc = docsCache.find(d => d.id === id);
      if (doc) putDoc(doc, keepalive).catch(() => {});
    }
  }
  window.addEventListener('pagehide', () => { if (mode === 'server') flush(true); });
  window.addEventListener('beforeunload', e => {
    if (mode === 'server' && (pending.size || inflight)) { flush(true); e.preventDefault(); e.returnValue = ''; }
  });
  function hasUnsaved() { return pending.size > 0 || inflight > 0; }

  // Jenis surat bawaan. layout 'surat' = surat dinas (nomor, perihal, kepada); 'naskah' = berjudul (keterangan, tugas, berita acara)
  const num = (v, a, b, d) => Math.min(b, Math.max(a, Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d));
  // pola nomor: Surat Keputusan memakai kode jenis dahulu, jenis lain kode instansi dahulu
  const NOMOR_SK = '{urut}/{kode}/{instansi}/{bulan}/{tahun}', NOMOR_UMUM = '{urut}/{instansi}/{kode}/{bulan}/{tahun}';
  const TUGAS_BODY_V12 = 'Yang bertanda tangan di bawah ini menugaskan kepada:\n\nNama : ...\nJabatan : ...\n\nUntuk ... yang dilaksanakan pada:\n\nHari/Tanggal : ...\nTempat : ...\n\nDemikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.';
  const TEMPLATES = {
    undangan: {
      label: 'Surat Undangan', desc: 'Rapat, acara, kegiatan', kode: 'UND', layout: 'surat', salam: true,
      perihal: 'Undangan Rapat', kepada: 'Bapak/Ibu ...\ndi\nTempat', salamGap: 5,
      authority: [{ text: 'PIMPINAN ...', font: '', size: 12, color: '#000000', bold: true }],
      signLayout: { rightStart: 11.8 },
      body: 'Sehubungan dengan ..., kami mengundang Bapak/Ibu untuk hadir pada:\n\nHari/Tanggal : Senin, 4 Januari 2027\nWaktu : 09.00 WIB s.d. selesai\nTempat : Ruang Rapat\nAcara : ...\n\nMengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat pada waktunya. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.',
    },
    permohonan: {
      label: 'Surat Permohonan', desc: 'Izin, bantuan, peminjaman', kode: 'PMH', layout: 'surat', salam: true, salamGap: 5,
      perihal: 'Permohonan ...', kepada: 'Bapak/Ibu ...\ndi\nTempat',
      authority: [{ text: 'PIMPINAN ...', font: '', size: 12, color: '#000000', bold: true }],
      signLayout: { rightStart: 11.8 },
      body: 'Sehubungan dengan akan dilaksanakannya ..., dengan ini kami mengajukan permohonan ... kepada Bapak/Ibu.\n\nSebagai bahan pertimbangan, bersama ini kami lampirkan ...\n\nDemikian permohonan ini kami sampaikan. Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.',
    },
    pemberitahuan: {
      label: 'Surat Pemberitahuan', desc: 'Informasi resmi ke pihak lain', kode: 'PBR', layout: 'surat', salam: true, salamGap: 5,
      perihal: 'Pemberitahuan ...', kepada: 'Bapak/Ibu ...\ndi\nTempat',
      authority: [{ text: 'PIMPINAN ...', font: '', size: 12, color: '#000000', bold: true }],
      signLayout: { rightStart: 11.8 },
      body: 'Bersama surat ini kami beritahukan bahwa ...\n\nDemikian pemberitahuan ini kami sampaikan. Atas perhatiannya, kami ucapkan terima kasih.',
    },
    keterangan: {
      label: 'Surat Keterangan', desc: 'Aktif kuliah, bekerja, dll.', kode: 'KET', layout: 'naskah', judul: 'SURAT KETERANGAN', rincianRata: true, tanggalGaya: 'kota', signLayout: { rightStart: 11.8 },
      perihal: 'Keterangan ...',
      body: 'Yang bertanda tangan di bawah ini:\n\nNama : ...\nJabatan : ...\n\nmenerangkan dengan sebenarnya bahwa:\n\nNama : ...\nNIM : ...\nProgram Studi : ...\n\nadalah benar ...\n\nDemikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.',
    },
    tugas: {
      label: 'Surat Tugas', desc: 'Penugasan pegawai/dosen', kode: 'ST', layout: 'naskah', judul: 'SURAT TUGAS', rincianRata: true, tanggalGaya: 'kota', signLayout: { rightStart: 11.8 },
      perihal: 'Penugasan ...',
      body: 'Yang bertanda tangan di bawah ini menugaskan kepada:\n\nNama : ...\nJabatan : ...\nKeperluan : ...\n\nDemikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.',
    },
    mandat: {
      label: 'Surat Mandat', desc: 'Pemberian mandat/kuasa', kode: 'SM', layout: 'naskah', judul: 'SURAT MANDAT', rincianRata: true, tanggalGaya: 'kota', signLayout: { rightStart: 11.8 },
      perihal: 'Mandat ...',
      body: 'Yang bertanda tangan di bawah ini memberikan mandat kepada:\n\nNama : ...\nJabatan : ...\n\nuntuk ...\n\nDemikian surat mandat ini dibuat untuk dipergunakan sebagaimana mestinya.',
    },
    pengumuman: {
      label: 'Pengumuman', desc: 'Informasi untuk umum', kode: 'PENG', layout: 'naskah', judul: 'PENGUMUMAN',
      perihal: 'Pengumuman ...',
      body: 'Diberitahukan kepada seluruh ... bahwa ...\n\n1. ...\n2. ...\n\nDemikian pengumuman ini disampaikan untuk diketahui dan dilaksanakan sebagaimana mestinya.',
    },
    beritaacara: {
      label: 'Berita Acara', desc: 'Catatan resmi kegiatan', kode: 'BA', layout: 'naskah', judul: 'BERITA ACARA', rincianRata: true, tanggalGaya: 'kota', signLayout: { rightStart: 11.8 },
      perihal: 'Berita Acara ...',
      body: 'Pada hari ini ..., tanggal ..., bertempat di ..., telah dilaksanakan ... dengan rincian sebagai berikut:\n\n## Peserta\n\n1. ...\n2. ...\n\n## Hasil\n\n1. ...\n2. ...\n\nDemikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.',
    },
    keputusan: {
      label: 'Surat Keputusan', desc: 'SK dengan konsideran', kode: 'SK', layout: 'naskah', useTentang: true, signers: 2, jabatanPos: 'bawah', tujuan: 'internal', nomorPola: NOMOR_SK,
      judul: 'KEPUTUSAN PIMPINAN ...', perihal: 'PENETAPAN ...',
      authority: [{ text: 'PIMPINAN ...', font: '', size: 12, color: '#000000', bold: true }],
      body: 'PIMPINAN ..., setelah:\n\nMenimbang : a. bahwa ...;\nb. bahwa ...;\nMengingat : 1. Anggaran Dasar dan Anggaran Rumah Tangga ...;\n2. ...;\nMemperhatikan : ...\n\n[tengah] **MEMUTUSKAN**\n\nMenetapkan : ...\nKESATU : ...\nKEDUA : ...\nKETIGA : Keputusan ini berlaku sejak tanggal ditetapkan, dengan ketentuan apabila di kemudian hari terdapat kekeliruan akan diadakan perbaikan sebagaimana mestinya.',
    },
    kosong: { label: 'Surat Kosong', desc: 'Mulai dari nol', kode: 'UM', layout: 'surat', perihal: '', kepada: '', body: 'Dengan hormat,\n\n' },
  };
  const TPL_FIELDS = ['label', 'desc', 'kode', 'layout', 'judul', 'perihal', 'kepada', 'body', 'signers', 'jabatanPos', 'useTentang', 'authority', 'tujuan', 'judulStyle', 'tentangStyle', 'spacing', 'signLayout',
    'sifat', 'lampiranText', 'lampiranStyle', 'salam', 'salamBuka', 'salamTutup', 'tembusan', 'showKop', 'signerId', 'signer2Id', 'marks', 'lampiranOn', 'lampiranIsi', 'lampiranJudul', 'lampiranTebal', 'lampiranKiri', 'rincianRata', 'tanggalGaya', 'salamGap', 'nomorPola', 'images', 'style'];
  // baris bergaya: kop surat dan pihak berwenang
  const cleanRow = r => ({ text: String((r && r.text) || ''), font: String((r && r.font) || ''), size: Math.min(40, Math.max(6, Number(r && r.size) || 12)),
    color: /^#[0-9a-f]{6}$/i.test((r && r.color) || '') ? r.color : '#000000', bold: !(r && r.bold === false), italic: !!(r && r.italic), underline: !!(r && r.underline) });
  const cleanRows = rows => Array.isArray(rows) ? rows.map(cleanRow) : [];
  // gaya per baris tanpa teks (judul naskah, TENTANG); teksnya tetap di judul/perihal
  // Tata letak per jenis surat. Jarak dalam pt (1 pt = 0,0353 cm), posisi dalam cm dari margin kiri.
  const SPACING = { bismKop: 6, judulBism: 6, nomorJudul: 6, tentangNomor: 8, garisTentang: 6, isiGaris: 6, isiNomor: 18 };
  const SIGN_LAYOUT = { rightStart: 9.8, leftIndent: 0, gap: 2.2 };
  const cleanNums = (o, def, lo, hi) => Object.fromEntries(Object.entries(def).map(([k, d]) => {
    const v = Number(o && o[k]); return [k, Number.isFinite(v) && o[k] !== '' && o[k] != null ? Math.min(hi, Math.max(lo, v)) : d];
  }));
  const cleanStyles = st => Array.isArray(st) ? st.slice(0, 12).map(r => { const { text, ...rest } = cleanRow(r); return rest; }) : [];
  const SIFAT = ['Biasa', 'Penting', 'Segera', 'Rahasia', '-'];
  // surat dinas bersalam (mis. Surat Undangan): salam pembuka dan penutup, dicetak tebal miring
  const SALAM_BUKA = "Assalamu'alaikum Wr. Wb.";
  const SALAM_TUTUP = "Billahittaufiq Wal Hidayah\nWassalamu'alaikum Wr. Wb.";
  // hanya gambar yang masih dipakai teksnya
  const cleanImages = (imgs, text) => {
    const out = {};
    if (imgs && typeof imgs === 'object') Object.entries(imgs).forEach(([id, im]) => {
      if (im && /^data:image\/(png|jpe?g|gif|webp);base64,/.test(im.data || '') && text.includes(id)) out[id] = { data: im.data, w: Number(im.w) || 0, h: Number(im.h) || 0 };
    });
    return out;
  };
  const cleanTemplate = t => {
    const naskah = t.layout === 'naskah';
    return {
      key: t.key, label: String(t.label || 'Surat'), desc: String(t.desc || ''), kode: String(t.kode || 'UM').trim() || 'UM',
      layout: naskah ? 'naskah' : 'surat', judul: String(t.judul || ''), perihal: String(t.perihal || ''),
      kepada: String(t.kepada || ''), body: String(t.body || ''),
      signers: Number(t.signers) === 2 ? 2 : 1,
      jabatanPos: t.jabatanPos === 'bawah' || t.jabatanPos === 'atas' ? t.jabatanPos : 'atas',
      useTentang: naskah && !!t.useTentang,
      authority: cleanRows(t.authority),
      tujuan: t.tujuan === 'internal' || t.tujuan === 'eksternal' ? t.tujuan : (naskah ? 'internal' : 'eksternal'),
      judulStyle: cleanStyles(t.judulStyle), tentangStyle: cleanStyles(t.tentangStyle),
      spacing: cleanNums(t.spacing, SPACING, 0, 72),
      signLayout: cleanNums(t.signLayout, SIGN_LAYOUT, 0, 18),
      // kelengkapan surat yang diatur admin (dulu di panel kiri workspace)
      sifat: SIFAT.includes(t.sifat) ? t.sifat : 'Biasa',
      // tulisan baris "Lampiran", per baris dengan gaya masing-masing (seperti TENTANG)
      lampiranText: String(t.lampiranText == null ? '1 (satu) berkas' : t.lampiranText),
      lampiranStyle: cleanStyles(t.lampiranStyle),
      salam: !naskah && !!t.salam,
      salamBuka: String(t.salamBuka == null ? SALAM_BUKA : t.salamBuka),
      salamTutup: String(t.salamTutup == null ? SALAM_TUTUP : t.salamTutup),
      tembusan: String(t.tembusan || ''),
      showKop: t.showKop !== false,
      signerId: String(t.signerId || ''), signer2Id: String(t.signer2Id || ''),
      marks: { sig1: !!(t.marks && t.marks.sig1), sig2: !!(t.marks && t.marks.sig2), stamp: !!(t.marks && t.marks.stamp) },
      // halaman lampiran dibakukan admin: ada/tidak, judul kepala, dan isinya (tidak diubah di workspace)
      lampiranOn: !!t.lampiranOn, lampiranIsi: String(t.lampiranIsi || ''), lampiranJudul: String(t.lampiranJudul || ''),
      lampiranTebal: t.lampiranTebal !== false, lampiranKiri: num(t.lampiranKiri, 0, 12, 0),
      // rincian "Label : isi" tanpa jorok (sejajar kalimat pembuka); tempat & tanggal naskah: "Ditetapkan di" atau gaya Surat Undangan
      rincianRata: !!t.rincianRata, tanggalGaya: naskah && t.tanggalGaya === 'kota' ? 'kota' : 'penetapan',
      // surat bersalam: baris kosong antara "Kepada Yth." dan salam pembuka
      salamGap: num(t.salamGap, 0, 20, 1),
      // pola nomor khusus jenis ini (kosong = pola umum)
      nomorPola: String(t.nomorPola || '').includes('{urut}') ? String(t.nomorPola).trim() : '',
      // pedoman format (Daftar Pedoman) yang dipakai jenis ini; kosong = pedoman standar
      formatId: t.formatId != null ? String(t.formatId).slice(0, 40) : (PEDOMAN_BAWAAN[t.key] || ''),
      // gambar di isi baku / lampiran baku, dan gaya seluruh isi (huruf, warna, ukuran, spasi) dari toolbar admin
      images: cleanImages(t.images, String(t.body || '') + '\n' + String(t.lampiranIsi || '')),
      style: t.style && typeof t.style === 'object' && t.style.isi && typeof t.style.isi === 'object' ? { isi: (({ line, ...r }) => r)(t.style.isi) } : {}, // spasi baris tidak diatur per jenis
    };
  };

  // Format halaman bawaan surat dinas (A4, margin 2-2-2-3)
  const DEFAULT_FORMAT = {
    font: 'Tahoma', size: 12, line: 1.15, chapterSize: 14,
    top: 2, right: 2, bottom: 2, left: 3, indent: 0, gap: 6, align: 'justify', paper: 'A4',
  };
  // ukuran kertas (cm): lebar x tinggi
  const PAPERS = { A4: { w: 21, h: 29.7, label: 'A4 (21 × 29,7 cm)' }, F4: { w: 21, h: 33, label: 'F4 (21 × 33 cm)' }, Legal: { w: 22, h: 36, label: 'Legal (22 × 36 cm)' } };
  const FORMAT_FIELDS = Object.keys(DEFAULT_FORMAT);
  const LINE = 1.15;
  const pickFormat = f => {
    const o = Object.fromEntries(FORMAT_FIELDS.map(k => [k, f && f[k] != null ? f[k] : DEFAULT_FORMAT[k]]));
    if (!PAPERS[o.paper]) o.paper = 'A4';
    o.font = 'Tahoma'; // huruf baku semua surat (kop surat diatur sendiri per baris)
    o.line = LINE; // spasi baris baku 1,15 (kop, tempat-tanggal, dan penanda tangan spasi 1)
    return o;
  };

  // ---------- Pengaturan admin ----------
  const SETTINGS_KEY = 'ruangtulis.settings.v1';
  const SETTINGS_VERSION = 2; // 2 = surat menyurat (versi 1 = skripsi)

  function builtinTemplates() {
    return Object.entries(TEMPLATES).map(([key, t]) => cleanTemplate({ key, ...t }));
  }
  function defaultKop(inst) {
    inst = inst || {};
    return {
      rows: [
        { text: inst.university || 'NAMA INSTANSI', font: '', size: 13, color: '#000000', bold: true },
        { text: inst.faculty || 'NAMA UNIT KERJA', font: '', size: 16, color: '#000000', bold: true },
      ],
      alamat: 'Jl. Alamat Lengkap No. 1, Kota, Kode Pos',
      kontak: 'Telp. (021) 000000 · Email: info@instansi.ac.id · www.instansi.ac.id',
      logoLeft: inst.logo ? { data: inst.logo, w: 2.3, x: 0, y: 0, wrap: 'front' } : null, logoRight: null, unit: 'INST', kota: 'Kota',
      bismillah: { ...BISMILLAH },
    };
  }
  const LOGO_RE = /^data:image\/(png|jpe?g|gif|webp);base64,/;
  // Picture Format logo: tata letak teks (wrap), ukuran (lebar/tinggi), pangkas (crop, % tiap sisi), posisi
  const WRAPS = ['inline', 'square', 'tight', 'through', 'topBottom', 'behind', 'front'];
  const BISMILLAH = { show: true, size: 20, data: '', w: 6 };
  function cleanLogo(l) {
    if (!l || !LOGO_RE.test(l.data || '')) return null;
    const c = l.crop || {};
    const crop = { t: num(c.t, 0, 45, 0), r: num(c.r, 0, 45, 0), b: num(c.b, 0, 45, 0), l: num(c.l, 0, 45, 0) };
    const h = Number(l.h) > 0 ? num(l.h, 0.3, 10, 2.3) : null;
    return { data: l.data, w: num(l.w, 0.3, 10, 2.3), h, x: num(l.x, -10, 20, 0), y: num(l.y, -5, 10, 0),
      wrap: WRAPS.includes(l.wrap) ? l.wrap : 'front', crop, lock: l.lock !== false,
      ratio: Number(l.ratio) > 0 ? num(l.ratio, 0.02, 50, 1) : null };
  }
  function cleanBismillah(b) {
    b = { ...BISMILLAH, ...(b || {}) };
    return { show: b.show !== false, size: num(b.size, 10, 60, 20), w: num(b.w, 1, 16, 6),
      data: LOGO_RE.test(b.data || '') ? b.data : '' };
  }
  // kop versi sebelumnya (teks per baris, satu logo, kode instansi) -> bentuk baru
  function cleanKop(k, base) {
    k = { ...base, ...(k || {}) };
    if (!Array.isArray(k.rows)) {
      const ls = String(k.lines || '').split('\n').map(x => x.trim()).filter(Boolean);
      k.rows = ls.length ? ls.map((text, i) => ({ text, size: i === ls.length - 1 ? 16 : 13, bold: true })) : base.rows;
    }
    if (k.logo && !k.logoLeft) k.logoLeft = { data: k.logo, w: 2.3, x: 0, y: 0, wrap: 'front' };
    if (k.instansi && !k.unitMigrated) k.unit = k.instansi;
    return { rows: cleanRows(k.rows), alamat: String(k.alamat || ''), kontak: String(k.kontak || ''), kota: String(k.kota || ''),
      unit: String(k.unit || ''), logoLeft: cleanLogo(k.logoLeft), logoRight: cleanLogo(k.logoRight), unitMigrated: true,
      bismillah: cleanBismillah(k.bismillah), stempel: LOGO_RE.test(k.stempel || '') ? k.stempel : '' };
  }
  // Unit (kop surat dan administrasi sendiri): BPL = pengaturan utama (kop, penanda tangan, penomoran di tingkat atas);
  // Bidang PA dan Komisariat menyimpan kop, penanda tangan, dan kode/pola penomoran sendiri di s.units.
  const UNITS = [{ id: 'bpl', name: 'BPL', full: 'Badan Pengelola Latihan' }, { id: 'pa', name: 'Bidang PA', full: 'Bidang PA' }, { id: 'kom', name: 'Komisariat', full: 'Komisariat' }];
  const NUM_UNIT = ['pattern', 'digits', 'internal', 'external']; // bagian penomoran yang terpisah per unit
  const pickKeys = (o, keys) => Object.fromEntries(keys.filter(k => o && o[k] !== undefined).map(k => [k, o[k]]));
  const copy = o => JSON.parse(JSON.stringify(o));
  function cleanSigners(L) {
    return (Array.isArray(L) ? L : []).filter(x => x && typeof x === 'object')
      .map(x => ({ id: x.id || uid(), jabatan: String(x.jabatan || ''), nama: String(x.nama || ''), img: LOGO_RE.test(x.img || '') ? x.img : '' }));
  }
  // unit lain dimulai dari salinan kop, penanda tangan, dan penomoran BPL
  function cleanUnits(list, s) {
    list = Array.isArray(list) ? list : [];
    return UNITS.map(def => {
      const u = list.find(x => x && x.id === def.id) || {};
      if (def.id === 'bpl') return { id: def.id, name: def.name };
      return { id: def.id, name: def.name,
        kop: cleanKop(u.kop || copy(s.kop), s.kop),
        signers: cleanSigners(u.signers || copy(s.signers)),
        numbering: { ...pickKeys(s.numbering, NUM_UNIT), ...pickKeys(u.numbering, NUM_UNIT) } };
    });
  }
  // tampilan pengaturan untuk satu unit: kop, penanda tangan, dan penomoran milik unit itu; lainnya bersama
  function unitView(s, id) {
    const u = id && id !== 'bpl' && (s.units || []).find(x => x.id === id && x.kop);
    if (!u) return { ...s, unitId: 'bpl' };
    return { ...s, kop: u.kop, signers: u.signers, numbering: { ...s.numbering, ...u.numbering }, unitId: id,
      unitBase: { kop: s.kop, signers: s.signers, numbering: s.numbering } };
  }
  // kebalikan unitView: kembalikan perubahan unit ke tempatnya sebelum disimpan
  function packUnit(v) {
    const { unitId, unitBase, ...s } = v;
    if (!unitBase) return s;
    const N = v.numbering || {}, shared = Object.fromEntries(Object.entries(N).filter(([k]) => !NUM_UNIT.includes(k)));
    return { ...s, kop: unitBase.kop, signers: unitBase.signers, numbering: { ...unitBase.numbering, ...shared },
      units: (s.units || []).map(u => u.id === unitId ? { ...u, kop: v.kop, signers: v.signers, numbering: pickKeys(N, NUM_UNIT) } : u) };
  }
  const UNIT_KEY = 'ruangtulis.unit';
  function activeUnit() { const v = localStorage.getItem(UNIT_KEY); return UNITS.some(u => u.id === v) ? v : 'bpl'; }
  function setActiveUnit(id) { if (UNITS.some(u => u.id === id)) localStorage.setItem(UNIT_KEY, id); }
  const unitOf = doc => (doc && UNITS.some(u => u.id === doc.unit) ? doc.unit : 'bpl');
  const unitName = id => (UNITS.find(u => u.id === id) || UNITS[0]).name;
  function settingsFor(doc) { return getSettings(unitOf(doc)); }
  // nomor urut terpisah per unit: kode penghitung unit lain diberi awalan, mis. "pa.UND"
  const counterKode = (kode, unit) => (unit && unit !== 'bpl' ? unit + '.' : '') + (kode || 'UM');
  // Pedoman format per kelompok jenis surat
  const PEDOMAN_GRUP = [['f-undangan', 'Format Surat Undangan'], ['f-mandat', 'Format Surat Mandat'], ['f-keputusan', 'Format Surat Keputusan'], ['dinas', 'Format Surat Umum']];
  const PEDOMAN_BAWAAN = { undangan: 'f-undangan', permohonan: 'f-undangan', pemberitahuan: 'f-undangan',
    mandat: 'f-mandat', tugas: 'f-mandat', keterangan: 'f-mandat', beritaacara: 'f-mandat', keputusan: 'f-keputusan', pengumuman: 'dinas', kosong: 'dinas' };
  // Unsur format (tata letak) sebuah jenis surat, untuk menyamakan format antarjenis tanpa mengubah isi bakunya
  const FORMAT_KEYS = ['layout', 'salam', 'salamBuka', 'salamTutup', 'salamGap', 'signLayout', 'spacing', 'authority', 'signers', 'jabatanPos',
    'signerId', 'signer2Id', 'sifat', 'lampiranStyle', 'marks', 'showKop', 'style', 'rincianRata', 'tanggalGaya', 'judulStyle', 'tentangStyle'];
  function copyFormat(from, to) {
    FORMAT_KEYS.forEach(k => { if (from[k] !== undefined) to[k] = JSON.parse(JSON.stringify(from[k])); });
    return to;
  }
  const OLD_BUILTINS = ['undangan', 'permohonan', 'pemberitahuan', 'keterangan', 'tugas', 'pengumuman', 'beritaacara', 'kosong'];
  function baseSettings(inst) {
    return {
      version: SETTINGS_VERSION, signV: 2, nipV: 1, salamV: 1, posV: 1, r13V: 1, r14V: 1, r16V: 1,
      formats: [
        ...PEDOMAN_GRUP.map(([id, name]) => ({ id, name, ...DEFAULT_FORMAT })),
      ],
      defaultFormatId: 'dinas', lockFormat: false,
      kop: defaultKop(inst),
      signers: [{ id: 'ttd1', jabatan: 'Kepala ...', nama: 'Nama Pejabat, S.T., M.T.' }],
      numbering: { pattern: NOMOR_UMUM, digits: 3, internal: 'A', external: 'B', resetYear: 'hijriah', hijriOffset: 0, showHijri: true, v: 3 },
      templates: builtinTemplates(),
      builtinKeys: builtinTemplates().map(t => t.key),
      pinHash: hashPin('admin'),
    };
  }
  function defaultSettings(inst) {
    const s = baseSettings(inst);
    s.units = cleanUnits([], s);
    return s;
  }
  function hashPin(pin) {
    // bukan pengamanan sungguhan: hanya penghalang agar pengguna tidak asal mengubah
    let h = 5381; for (const c of 'ruangtulis:' + pin) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return h.toString(36);
  }
  // unit: id unit (bpl/pa/kom) untuk tampilan kop, penanda tangan, dan penomoran unit itu
  function getSettings(unit) {
    const s = loadSettings();
    return unit ? unitView(s, unit) : s;
  }
  function loadSettings() {
    let saved = null;
    if (mode === 'server') saved = settingsCache;
    else { try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch {} }
    if (!saved) return defaultSettings();
    // pengaturan lama (skripsi): pertahankan PIN, logo, nama instansi, dan izin pendaftaran saja
    if ((saved.version || 1) < SETTINGS_VERSION) {
      const base = defaultSettings(saved.institution);
      return { ...base, pinHash: saved.pinHash || base.pinHash, allowRegistration: saved.allowRegistration };
    }
    const base = defaultSettings();
    const s = { ...base, ...saved, kop: cleanKop(saved.kop, base.kop), numbering: { ...base.numbering, ...(saved.numbering || {}) } };
    s.numbering.hijriOffset = Math.max(-3, Math.min(3, Number(s.numbering.hijriOffset) || 0));
    // sejak {tahun} = tahun Hijriah, nomor urut ikut dimulai ulang tiap tahun Hijriah
    if (!(saved.numbering && saved.numbering.v >= 3)) { s.numbering.resetYear = 'hijriah'; s.numbering.v = 3; }
    if (!Array.isArray(s.formats) || !s.formats.length) s.formats = base.formats;
    s.formats = s.formats.map(f => ({ id: f.id || uid(), name: f.name || 'Format', ...pickFormat(f) }));
    if (!s.formats.some(f => f.id === s.defaultFormatId)) s.defaultFormatId = s.formats[0].id;
    if (!Array.isArray(s.templates) || !s.templates.length) s.templates = base.templates;
    s.templates = s.templates.filter(t => t && t.key).map(cleanTemplate);
    // NIP/NBM/NIDN tidak dipakai lagi: baris "NIP : ..." kosong di isi baku dihapus sekali
    if (!(saved.nipV >= 1)) { s.templates.forEach(t => { t.body = String(t.body || '').replace(/^(NIP|NBM|NIDN)\s*:\s*\.{3}\s*\n/gim, ''); }); s.nipV = 1; }
    // putaran 9: Surat Undangan memakai pola bersalam (Assalamu'alaikum ... Wassalamu'alaikum), sekali saja
    if (!(saved.salamV >= 1)) {
      s.templates.forEach(t => {
        if (t.key !== 'undangan' || t.layout !== 'surat') return;
        t.salam = true;
        t.body = String(t.body || '').replace(/^\s*dengan hormat,?[ \t]*\n+/i, '');
        if (!t.authority.length) t.authority = cleanRows(TEMPLATES.undangan.authority);
      });
      s.salamV = 1;
    }
    // putaran 10: blok kanan Surat Undangan (Kepada Yth., tanggal, pihak berwenang, tanda tangan kanan) digeser 2 cm ke kanan
    if (!(saved.posV >= 1)) {
      s.templates.forEach(t => { if (t.key === 'undangan' && t.salam && t.signLayout.rightStart === SIGN_LAYOUT.rightStart) t.signLayout.rightStart = SIGN_LAYOUT.rightStart + 2; });
      s.posV = 1;
    }
    // putaran 6: penanda tangan kiri kembali rata margin kiri (jorok 1 cm bawaan lama dihapus sekali)
    if (!(saved.signV >= 2)) { s.templates.forEach(t => { if (t.signLayout && t.signLayout.leftIndent === 1) t.signLayout.leftIndent = 0; }); s.signV = 2; }
    // putaran 13: dua pola nomor (SK: kode dahulu; lainnya: instansi dahulu), rincian sejajar kalimat pembuka dan
    // tanggal gaya Surat Undangan untuk Surat Tugas/Keterangan/Mandat, 5 baris kosong sebelum salam Surat Undangan
    if (!(saved.r13V >= 1)) {
      const oldPat = !saved.numbering || !saved.numbering.pattern || saved.numbering.pattern === NOMOR_SK;
      if (oldPat) s.numbering.pattern = NOMOR_UMUM;
      s.templates.forEach(t => {
        if ((t.key === 'keputusan' || t.useTentang) && !t.nomorPola) t.nomorPola = NOMOR_SK;
        if (['keterangan', 'tugas', 'mandat'].includes(t.key) && t.layout === 'naskah') {
          t.rincianRata = true; t.tanggalGaya = 'kota';
          // posisi kota/tanggal, pihak berwenang, dan tanda tangan sama dengan Surat Undangan
          const und = s.templates.find(x => x.key === 'undangan');
          if (und && t.signLayout.rightStart === SIGN_LAYOUT.rightStart) t.signLayout.rightStart = und.signLayout.rightStart;
          if (t.key === 'tugas' && t.body === TUGAS_BODY_V12) t.body = TEMPLATES.tugas.body;
        }
        if (t.key === 'undangan' && t.salam && t.salamGap === 1) t.salamGap = 5;
      });
      s.r13V = 1;
    }
    // putaran 14: semua huruf Tahoma (kecuali kop); pedoman bawaan "Arial 11" berganti nama
    if (!(saved.r14V >= 1)) {
      s.formats.forEach(f => { if (f.id === 'arial11' && f.name === 'Arial 11') f.name = 'Ukuran 11'; });
      s.r14V = 1;
    }
    // putaran 16: Surat Permohonan & Pemberitahuan berformat Surat Undangan; Berita Acara berformat Surat Mandat
    if (!(saved.r16V >= 1)) {
      const T = k => s.templates.find(t => t.key === k);
      const und = T('undangan') || cleanTemplate({ key: 'undangan', ...TEMPLATES.undangan });
      const man = T('mandat') || cleanTemplate({ key: 'mandat', ...TEMPLATES.mandat });
      ['permohonan', 'pemberitahuan'].forEach(k => {
        const t = T(k); if (!t) return;
        copyFormat(und, t);
        t.body = String(t.body || '').replace(/^\s*Dengan hormat,?[ \t]*\n+/i, ''); // salam pembuka menggantikan "Dengan hormat,"
      });
      if (T('beritaacara')) copyFormat(man, T('beritaacara'));
      // Daftar Pedoman disusun per kelompok jenis surat; Spasi 1, Paragraf Menjorok, Ukuran 11 dihapus
      const OLD = ['spasi1', 'menjorok', 'arial11'];
      const base = pickFormat((!OLD.includes(s.defaultFormatId) && s.formats.find(f => f.id === s.defaultFormatId)) || s.formats.find(f => f.id === 'dinas'));
      const rest = s.formats.filter(f => !OLD.includes(f.id) && !PEDOMAN_GRUP.some(([id]) => id === f.id));
      s.formats = [...PEDOMAN_GRUP.map(([id, name]) => ({ ...(s.formats.find(f => f.id === id) || { ...base }), id, name })), ...rest];
      if (!s.formats.some(f => f.id === s.defaultFormatId)) s.defaultFormatId = 'dinas';
      s.r16V = 1;
    }
    if (!s.templates.length) s.templates = base.templates;
    // jenis bawaan yang baru ditambahkan pada versi aplikasi berikutnya ikut muncul di pengaturan lama
    const known = Array.isArray(saved.builtinKeys) ? saved.builtinKeys : OLD_BUILTINS;
    base.templates.forEach(t => { if (!known.includes(t.key) && !s.templates.some(x => x.key === t.key)) s.templates.splice(s.templates.length - (s.templates.some(x => x.key === 'kosong') ? 1 : 0), 0, t); });
    s.builtinKeys = base.templates.map(t => t.key);
    s.signers = cleanSigners(s.signers);
    s.units = cleanUnits(saved.units, s);
    return s;
  }
  // Mode server: mengembalikan Promise. Mode lokal: true/false.
  function saveSettings(s) {
    s = { ...packUnit(s), version: SETTINGS_VERSION };
    if (mode === 'server') {
      const { pinHash, ...clean } = s;
      settingsCache = JSON.parse(JSON.stringify(clean));
      emitSync('saving');
      return api('PUT', 'settings', { settings: clean }).then(() => { emitSync('saved'); return true; })
        .catch(e => { emitSync('error', e.message); throw e; });
    }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); return true; }
    catch (e) { console.warn('Gagal menyimpan pengaturan', e); return false; }
  }
  function checkPin(pin) { return hashPin(pin) === getSettings().pinHash; }

  function templates() { return getSettings().templates; }
  function template(key) { const t = templates(); return t.find(x => x.key === key) || t[0]; }

  function defaultFormat() {
    const s = getSettings();
    return pickFormat(s.formats.find(f => f.id === s.defaultFormatId));
  }
  function isFormatLocked() { return !!getSettings().lockFormat; }
  // Format halaman mengikuti Pedoman Format standar admin, kecuali penulis mengubah format surat itu sendiri
  // (doc.formatCustom). Surat lama tanpa tanda: dianggap mengikuti admin bila formatnya salah satu pedoman admin.
  function followsAdmin(doc) {
    if (doc.formatCustom != null) return !doc.formatCustom;
    if (!doc.format) return true;
    const f = JSON.stringify(pickFormat(doc.format));
    return getSettings().formats.some(x => JSON.stringify(pickFormat(x)) === f);
  }
  // pedoman sebuah jenis surat: yang dipilih di jenis surat itu, atau pedoman standar
  function pedomanId(typeKey, s = getSettings()) {
    const t = s.templates.find(x => x.key === typeKey), id = t && t.formatId;
    return id && s.formats.some(f => f.id === id) ? id : s.defaultFormatId;
  }
  function pedomanOf(docOrType) {
    const s = getSettings(), key = typeof docOrType === 'string' ? docOrType : docOrType && docOrType.type;
    return pickFormat(s.formats.find(f => f.id === pedomanId(key, s)));
  }
  function typesUsing(fid, s = getSettings()) { return s.templates.filter(t => pedomanId(t.key, s) === fid).map(t => t.key); }
  function formatOf(doc) {
    if (isFormatLocked() || followsAdmin(doc)) return pedomanOf(doc);
    return pickFormat({ ...pedomanOf(doc), ...(doc.format || {}) });
  }

  // ---------- Nomor surat otomatis ----------
  // Penghitung per kode per tahun. Mode server: diambil dari server agar tidak ada nomor ganda.
  const COUNTER_KEY = 'ruangtulis.counters.v1';
  function localCounters() { try { return JSON.parse(localStorage.getItem(COUNTER_KEY)) || {}; } catch { return {}; } }
  // tahun penghitung: Masehi atau Hijriah, sesuai pengaturan admin
  function counterYear(doc) {
    const N = getSettings().numbering;
    if (N.resetYear === 'hijriah') { const h = Formatter.hijri(doc.tanggal, N.hijriOffset); if (h) return h.year; }
    return Number((doc.tanggal || todayIso()).slice(0, 4));
  }
  async function nextNumber(kode, year) {
    if (mode === 'server') return (await api('POST', 'nomor', { kode, tahun: Number(year) })).urut;
    const c = localCounters(), k = `${kode}|${year}`;
    c[k] = (Number(c[k]) || 0) + 1;
    localStorage.setItem(COUNTER_KEY, JSON.stringify(c));
    return c[k];
  }
  async function getCounters() {
    if (mode === 'server') return (await api('GET', 'admin/counters')).counters || {};
    return localCounters();
  }
  async function setCounters(c) {
    if (mode === 'server') return api('PUT', 'admin/counters', { counters: c });
    localStorage.setItem(COUNTER_KEY, JSON.stringify(c));
  }
  function formatNomor(doc, urut) {
    const S = settingsFor(doc);
    const N = S.numbering;
    const tpl = (S.templates || []).find(t => t.key === doc.type);
    return Formatter.nomor((tpl && tpl.nomorPola) || N.pattern, { urut, kode: doc.kode, instansi: doc.tujuan === 'internal' ? N.internal : N.external, unit: S.kop.unit,
      iso: doc.tanggal, digits: Number(N.digits) || 3, hijriOffset: N.hijriOffset });
  }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Dokumen skripsi lama diubah jadi naskah agar tetap bisa dibuka
  function normalize(d) {
    if (!d || d.kind === 'surat') return d;
    const body = (d.chapters || []).map(c => `## ${c.title}\n\n${c.body || ''}`).join('\n\n');
    return {
      id: d.id, kind: 'surat', type: 'lama', typeLabel: 'Dokumen lama', layout: 'naskah', kode: 'UM',
      title: d.title || 'Dokumen lama', judul: d.title || '', perihal: d.title || '', nomor: '', sifat: '-', lampiran: '-',
      tanggal: todayIso(), tempat: '', kepada: '', body, ttd: { jabatan: '', nama: d.author || '' }, tembusan: '',
      showKop: true, images: d.images || {}, format: d.format, createdAt: d.createdAt || Date.now(), updatedAt: d.updatedAt || Date.now(), history: d.history || [],
    };
  }

  function load() {
    const raw = mode === 'server' ? docsCache.slice() : localDocs();
    return raw.map(normalize);
  }
  function localDocs() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
  function save(docs) {
    try { localStorage.setItem(KEY, JSON.stringify(docs)); return true; }
    catch (e) { console.warn('Gagal menyimpan', e); return false; }
  }

  function all() { return load().sort((a, b) => b.updatedAt - a.updatedAt); }
  function get(id) { return load().find(d => d.id === id); }

  function store(doc) {
    if (mode === 'server') { docsCache.push(doc); putDoc(doc).catch(() => {}); return doc; }
    const docs = localDocs(); docs.push(doc); save(docs);
    return doc;
  }

  // Penanda tangan jenis surat: yang dipilih admin, atau orang pertama/kedua di daftar
  function templateSigners(tpl, S) {
    const L = S.signers || [];
    const s1 = L.find(x => x.id === tpl.signerId) || L[0] || {};
    const s2 = L.find(x => x.id === tpl.signer2Id) || L.find(x => x !== s1) || {};
    const pick = s => ({ jabatan: s.jabatan || '', nama: s.nama || '', img: s.img || '' });
    return [pick(s1), pick(s2)];
  }
  // Kelengkapan surat dari admin (jenis surat): sifat, lampiran, tembusan, kop, penanda tangan, tanda tangan & stempel.
  // Dipasang saat surat dibuat dan setiap kali surat dibuka, supaya selalu mengikuti pengaturan admin.
  // Yang diisi per surat (nomor, tanggal, tempat, perihal, Kepada, judul, posisi tanda tangan) tidak diubah.
  function applyTemplateMeta(doc) {
    const tpl = template(doc.type);
    if (!tpl || tpl.key !== doc.type) return doc;
    const S = settingsFor(doc);
    const [t1, t2] = templateSigners(tpl, S);
    doc.typeLabel = tpl.label; doc.layout = tpl.layout; doc.kode = tpl.kode;
    doc.sifat = tpl.sifat;
    // lampiran sepenuhnya dari admin
    doc.lampiranOn = tpl.lampiranOn; doc.lampiranIsi = tpl.lampiranIsi; doc.lampiranJudul = tpl.lampiranJudul;
    doc.lampiranTebal = tpl.lampiranTebal; doc.lampiranKiri = tpl.lampiranKiri;
    doc.rincianRata = tpl.rincianRata; doc.tanggalGaya = tpl.tanggalGaya; doc.salamGap = tpl.salamGap;
    if (tpl.lampiranOn) doc.images = { ...(doc.images || {}), ...(tpl.images || {}) };
    const lt = tpl.lampiranText.split('\n').map(x => x.trim()).filter(Boolean).join('\n');
    doc.lampiran = doc.lampiranOn ? (lt && lt !== '-' ? lt : '1 (satu) berkas') : '-';
    doc.salam = tpl.salam; doc.salamBuka = tpl.salamBuka; doc.salamTutup = tpl.salamTutup;
    doc.tembusan = tpl.tembusan; doc.showKop = tpl.showKop;
    doc.signCount = tpl.signers; doc.jabatanPos = tpl.jabatanPos; doc.useTentang = tpl.useTentang;
    doc.authority = JSON.parse(JSON.stringify(tpl.authority || []));
    doc.ttd = t1; doc.ttd2 = t2;
    doc.stampImg = (S.kop && S.kop.stempel) || '';
    doc.marks = doc.marks || {};
    ['sig1', 'sig2', 'stamp'].forEach(k => { doc.marks[k] = { ...(doc.marks[k] || {}), on: !!tpl.marks[k] }; });
    followTemplate(doc, tpl);
    return doc;
  }
  // Isi baku, Kepada bawaan, lampiran baku, dan gaya isi dari admin ikut berubah selama penulis belum mengubahnya:
  // doc.tplBase menyimpan nilai bawaan yang terakhir dipasang; bila isi surat masih sama dengannya, nilai baru dipasang.
  const BASE_KEYS = ['body', 'kepada', 'style'];
  const same = (a, b) => JSON.stringify(a == null ? '' : a) === JSON.stringify(b == null ? '' : b);
  function followTemplate(doc, tpl) {
    if (!doc.tplBase) {
      // surat lama: mulai dilacak hanya untuk bagian yang masih sama persis dengan bawaan sekarang
      doc.tplBase = {};
      BASE_KEYS.forEach(k => { if (same(doc[k], tpl[k])) doc.tplBase[k] = JSON.parse(JSON.stringify(tpl[k] == null ? '' : tpl[k])); });
      return;
    }
    BASE_KEYS.forEach(k => {
      if (!(k in doc.tplBase) || !same(doc[k], doc.tplBase[k])) { delete doc.tplBase[k]; return; }
      if (same(tpl[k], doc.tplBase[k])) return;
      doc[k] = JSON.parse(JSON.stringify(tpl[k] == null ? '' : tpl[k]));
      doc.tplBase[k] = JSON.parse(JSON.stringify(tpl[k] == null ? '' : tpl[k]));
      if (k === 'body') doc.images = { ...(tpl.images || {}), ...(doc.images || {}) };
    });
  }
  function create({ type, perihal = '', kepada = null, tanggal = '', unit = activeUnit() }) {
    const tpl = template(type);
    const S = getSettings(unit);
    const now = Date.now();
    const p = perihal || tpl.perihal || tpl.label;
    const doc = {
      id: uid(), kind: 'surat', unit: unitOf({ unit }), type: tpl.key, typeLabel: tpl.label, layout: tpl.layout, kode: tpl.kode,
      title: p, perihal: p, judul: tpl.judul || tpl.label.toUpperCase(),
      nomor: '', tanggal: tanggal || todayIso(), tempat: S.kop.kota || '',
      kepada: kepada != null && kepada !== '' ? kepada : tpl.kepada, body: tpl.body,
      tujuan: tpl.tujuan, lampiranOn: tpl.lampiranOn, lampiranIsi: tpl.lampiranIsi,
      images: JSON.parse(JSON.stringify(tpl.images || {})), style: JSON.parse(JSON.stringify(tpl.style || {})), format: pedomanOf(tpl.key), formatCustom: false, createdAt: now, updatedAt: now, history: [],
    };
    return store(applyTemplateMeta(doc));
  }
  // Salin surat: isi sama, nomor dikosongkan, tanggal hari ini
  function duplicate(id) {
    const src = get(id); if (!src) return null;
    const now = Date.now();
    const copy = JSON.parse(JSON.stringify(src));
    return store({ ...copy, id: uid(), nomor: '', tanggal: todayIso(), title: (src.title || 'Surat') + ' (salinan)', createdAt: now, updatedAt: now, history: [] });
  }

  function update(doc) {
    doc.updatedAt = Date.now();
    const day = new Date().toISOString().slice(0, 10);
    const words = countWords(doc);
    doc.history = (doc.history || []).filter(h => h.day !== day).concat({ day, words }).slice(-30);
    if (mode === 'server') {
      docsCache = docsCache.map(d => (d.id === doc.id ? doc : d));
      if (!docsCache.some(d => d.id === doc.id)) docsCache.push(doc);
      queuePut(doc); return;
    }
    const docs = localDocs().map(d => (d.id === doc.id ? doc : d));
    return save(docs);
  }

  function remove(id) {
    if (mode === 'server') {
      clearTimeout(pending.get(id)); pending.delete(id);
      docsCache = docsCache.filter(d => d.id !== id);
      return api('DELETE', 'documents/' + id).catch(e => emitSync('error', e.message));
    }
    save(localDocs().filter(d => d.id !== id));
  }

  function stripMarkup(s) {
    return s.replace(/^#{1,3}\s*/gm, '').replace(/^>\s?/gm, '').replace(/\[(gambar|tabel)[^\]]*\]/gi, '')
      .replace(/\[(kiri|tengah|rata|kanan)\]/gi, '').replace(/[*|_^~:]/g, ' ');
  }
  function wordsIn(text) { const m = stripMarkup(text || '').match(/[\p{L}\p{N}'-]+/gu); return m ? m.length : 0; }
  function countWords(doc) { return wordsIn(doc.body); }

  // Kelengkapan surat: bagian wajib yang sudah diisi
  function checklist(doc) {
    const items = [
      ['Nomor surat', !!doc.nomor],
      ['Tanggal', !!doc.tanggal],
      doc.layout === 'naskah' ? ['Judul naskah', !!(doc.judul || '').trim()] : ['Perihal', !!(doc.perihal || '').trim()],
      ...(doc.layout === 'naskah' ? [] : [['Tujuan (Kepada)', !!(doc.kepada || '').trim() && !/\.\.\./.test(doc.kepada)]]),
      ['Isi tanpa titik-titik', wordsIn(doc.body) > 5 && !/\.\.\./.test(doc.body)],
      ['Penanda tangan', !!(doc.ttd && doc.ttd.nama && doc.ttd.jabatan)],
      ...(Number(doc.signCount) === 2 ? [['Penanda tangan kedua', !!(doc.ttd2 && doc.ttd2.nama && doc.ttd2.jabatan)]] : []),
    ];
    return items.map(([label, ok]) => ({ label, ok }));
  }
  function isFinal(doc) { return !!doc.nomor; }

  // terapkan pedoman ke surat yang jenisnya memakai pedoman itu (pedoman standar: juga surat yang jenisnya sudah dihapus)
  function applyFormatToAll(f, fid) {
    const s = getSettings(), types = typesUsing(fid, s), known = s.templates.map(t => t.key), others = fid === s.defaultFormatId;
    const hit = d => types.includes(d.type) || (others && !known.includes(d.type));
    const set = d => { d.format = pickFormat(f); d.formatCustom = false; };
    if (mode === 'server') {
      docsCache.filter(hit).forEach(set);
      return api('POST', 'admin/apply-format', { format: pickFormat(f), types, known, others }).then(r => r.updated);
    }
    const docs = localDocs(), mine = docs.filter(hit); mine.forEach(set); save(docs); return mine.length;
  }
  function countForFormat(fid) {
    const s = getSettings(), types = typesUsing(fid, s), known = s.templates.map(t => t.key), others = fid === s.defaultFormatId;
    return load().filter(d => types.includes(d.type) || (others && !known.includes(d.type))).length;
  }

  // Pindahkan dokumen lama dari browser ini ke akun di server
  async function importLocalDocs() {
    const docs = localDocs();
    let n = 0;
    for (const d of docs) {
      if (docsCache.some(x => x.id === d.id)) continue;
      let doc = { ...d };
      try { await api('PUT', 'documents/' + doc.id, { document: doc }); }
      catch (e) {
        if (e.status !== 404) throw e;            // id sudah dipakai akun lain: buat id baru
        doc = { ...d, id: uid() };
        await api('PUT', 'documents/' + doc.id, { document: doc });
      }
      docsCache.push(doc); n++;
    }
    try { localStorage.setItem('ruangtulis.migrated.' + user.username, '1'); } catch {}
    return n;
  }
  function localDocsToImport() {
    if (mode !== 'server' || !user) return 0;
    try { if (localStorage.getItem('ruangtulis.migrated.' + user.username)) return 0; } catch {}
    return localDocs().filter(d => !docsCache.some(x => x.id === d.id)).length;
  }
  function localSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch { return null; } }

  return {
    init, ready, api, hasUnsaved, flush: () => flush(true), importLocalDocs, localDocsToImport, localSettings,
    get mode() { return mode; }, get user() { return user; }, get status() { return status; },
    get hasServerSettings() { return !!settingsCache; },
    logout: () => api('POST', 'logout', undefined, { allow401: true }).finally(() => location.replace('login.html')),
    TEMPLATES, TPL_FIELDS, SPACING, SIGN_LAYOUT, DEFAULT_FORMAT, FORMAT_FIELDS, PAPERS, pickFormat, builtinTemplates, defaultSettings, getSettings, saveSettings,
    hashPin, checkPin, templates, template, defaultFormat, isFormatLocked, formatOf, UNITS, unitView, packUnit, activeUnit, setActiveUnit, unitOf, unitName, settingsFor, counterKode, pedomanId, pedomanOf, typesUsing, countForFormat, applyFormatToAll,
    nextNumber, counterYear, getCounters, setCounters, formatNomor, todayIso, cleanRow, cleanRows, cleanStyles, cleanLogo, cleanBismillah, WRAPS, BISMILLAH,
    all, get, create, applyTemplateMeta, reloadSettings, SIFAT, duplicate, update, remove, uid, wordsIn, countWords, checklist, isFinal };
})();

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'baru saja';
  if (s < 3600) return Math.floor(s / 60) + ' menit lalu';
  if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
  if (s < 86400 * 30) return Math.floor(s / 86400) + ' hari lalu';
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Dialog konfirmasi di dalam halaman (pengganti confirm())
function askConfirm(message, okLabel = 'Hapus') {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'modal-back open';
    back.innerHTML = `<div class="modal" style="max-width:400px"><h2>Konfirmasi</h2><p class="sub">${escapeHtml(message)}</p>
      <div class="modal-actions"><button class="btn" data-v="0">Batal</button><button class="btn btn-primary" style="background:var(--danger);border-color:var(--danger)" data-v="1">${escapeHtml(okLabel)}</button></div></div>`;
    back.addEventListener('click', e => {
      const v = e.target.dataset.v;
      if (e.target === back || v != null) { back.remove(); resolve(v === '1'); }
    });
    document.body.appendChild(back);
    back.querySelector('[data-v="1"]').focus();
  });
}
