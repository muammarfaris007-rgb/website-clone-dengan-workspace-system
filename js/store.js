// Penyimpanan data di localStorage
const Store = (() => {
  const KEY = 'ruangtulis.docs.v1';

  const TEMPLATES = {
    skripsi: {
      label: 'Skripsi',
      chapters: [
        ['PENDAHULUAN', '## Latar Belakang\n\n\n## Rumusan Masalah\n\n\n## Tujuan Penelitian\n\n\n## Manfaat Penelitian\n\n\n## Batasan Masalah\n\n'],
        ['TINJAUAN PUSTAKA', '## Penelitian Terdahulu\n\n\n## Landasan Teori\n\n'],
        ['METODOLOGI PENELITIAN', '## Tahapan Penelitian\n\n\n## Metode Pengumpulan Data\n\n\n## Metode Analisis\n\n'],
        ['HASIL DAN PEMBAHASAN', '## Hasil\n\n\n## Pembahasan\n\n'],
        ['KESIMPULAN DAN SARAN', '## Kesimpulan\n\n\n## Saran\n\n'],
      ],
    },
    proposal: {
      label: 'Proposal',
      chapters: [
        ['PENDAHULUAN', '## Latar Belakang\n\n\n## Rumusan Masalah\n\n\n## Tujuan\n\n'],
        ['TINJAUAN PUSTAKA', '## Landasan Teori\n\n'],
        ['METODOLOGI PENELITIAN', '## Tahapan Penelitian\n\n\n## Jadwal Penelitian\n\n'],
      ],
    },
    kp: {
      label: 'Laporan Kerja Praktik',
      chapters: [
        ['PENDAHULUAN', '## Latar Belakang\n\n\n## Tujuan Kerja Praktik\n\n'],
        ['GAMBARAN UMUM PERUSAHAAN', '## Sejarah Perusahaan\n\n\n## Struktur Organisasi\n\n'],
        ['PELAKSANAAN KERJA PRAKTIK', '## Kegiatan\n\n\n## Hasil Pekerjaan\n\n'],
        ['PENUTUP', '## Kesimpulan\n\n\n## Saran\n\n'],
      ],
    },
    kosong: { label: 'Dokumen Kosong', chapters: [['BAB BARU', '']] },
  };

  // Format halaman bawaan (pedoman umum skripsi)
  const DEFAULT_FORMAT = {
    font: 'Times New Roman', size: 12, line: 1.5, chapterSize: 14,
    top: 4, right: 3, bottom: 3, left: 4, indent: 1.25, gap: 6, align: 'justify',
  };
  const FORMAT_KEY = 'ruangtulis.defaultFormat';
  function defaultFormat() {
    try { return { ...DEFAULT_FORMAT, ...(JSON.parse(localStorage.getItem(FORMAT_KEY)) || {}) }; }
    catch { return { ...DEFAULT_FORMAT }; }
  }
  function setDefaultFormat(f) { try { localStorage.setItem(FORMAT_KEY, JSON.stringify(f)); } catch {} }
  // dokumen lama belum punya format: pakai bawaan
  function formatOf(doc) { return { ...DEFAULT_FORMAT, ...(doc.format || {}) }; }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
  }
  function save(docs) { try { localStorage.setItem(KEY, JSON.stringify(docs)); } catch (e) { console.warn("Gagal menyimpan", e); } }

  function all() { return load().sort((a, b) => b.updatedAt - a.updatedAt); }
  function get(id) { return load().find(d => d.id === id); }

  function create({ title, type, author = '', nim = '', prodi = '', advisor = '', year = new Date().getFullYear() }) {
    const tpl = TEMPLATES[type] || TEMPLATES.kosong;
    const now = Date.now();
    const doc = {
      id: uid(), title: title || 'Dokumen Tanpa Judul', type, typeLabel: tpl.label,
      author, nim, prodi, advisor, year: String(year),
      chapters: tpl.chapters.map(([t, body]) => ({ id: uid(), title: t, body })),
      references: [], format: defaultFormat(), createdAt: now, updatedAt: now, history: [],
    };
    const docs = load(); docs.push(doc); save(docs);
    return doc;
  }

  function update(doc) {
    doc.updatedAt = Date.now();
    // catat jumlah kata harian untuk statistik
    const day = new Date().toISOString().slice(0, 10);
    const words = countWords(doc);
    doc.history = (doc.history || []).filter(h => h.day !== day).concat({ day, words }).slice(-30);
    const docs = load().map(d => (d.id === doc.id ? doc : d));
    save(docs);
  }

  function remove(id) { save(load().filter(d => d.id !== id)); }

  function stripMarkup(s) {
    return s.replace(/^#{1,3}\s*/gm, '').replace(/\[(gambar|tabel)[^\]]*\]/gi, '').replace(/\[@[^\]]+\]/g, '').replace(/[*|_]/g, ' ');
  }
  function wordsIn(text) { const m = stripMarkup(text || '').match(/[\p{L}\p{N}'-]+/gu); return m ? m.length : 0; }
  function countWords(doc) { return doc.chapters.reduce((n, c) => n + wordsIn(c.body), 0); }

  // Bab dianggap "terisi" bila tiap subbab punya isi minimal 30 kata
  function chapterProgress(ch) {
    const w = wordsIn(ch.body.replace(/^#{2,3}.*$/gm, ''));
    return Math.min(100, Math.round((w / 300) * 100));
  }
  function docProgress(doc) {
    if (!doc.chapters.length) return 0;
    return Math.round(doc.chapters.reduce((n, c) => n + chapterProgress(c), 0) / doc.chapters.length);
  }

  return { TEMPLATES, DEFAULT_FORMAT, defaultFormat, setDefaultFormat, formatOf, all, get, create, update, remove, uid, wordsIn, countWords, chapterProgress, docProgress };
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
