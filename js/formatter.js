// Mengubah teks polos menjadi surat resmi berformat (kop, nomor, tanggal, tanda tangan)
const Formatter = (() => {
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  function parseDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  // "2026-12-19" -> "19 Desember 2026"
  function tanggal(iso) {
    const d = parseDate(iso);
    return d ? `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}` : '';
  }
  function hariTanggal(iso) {
    const d = parseDate(iso);
    return d ? `${HARI[d.getDay()]}, ${tanggal(iso)}` : '';
  }
  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // Nomor surat dari pola, contoh {urut}/{kode}/{instansi}/{bulan}/{tahun} -> 007/UND/FT-UPB/XII/2026
  function nomor(pattern, { urut, kode, instansi, iso, digits = 3 }) {
    const d = parseDate(iso) || new Date();
    return String(pattern || '{urut}/{kode}/{instansi}/{bulan}/{tahun}')
      .replace(/\{urut\}/g, String(urut).padStart(digits, '0'))
      .replace(/\{kode\}/g, kode || '')
      .replace(/\{instansi\}/g, instansi || '')
      .replace(/\{bulan\}/g, ROMAN[d.getMonth() + 1])
      .replace(/\{bln\}/g, String(d.getMonth() + 1).padStart(2, '0'))
      .replace(/\{tahun\}/g, String(d.getFullYear()))
      .replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, '');
  }

  function inline(text) {
    let s = escapeHtml(text);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__(?!\s)(.+?)__/g, '<u>$1</u>');
    s = s.replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');
    s = s.replace(/\^([^\s^]{1,30})\^/g, '<sup>$1</sup>');
    s = s.replace(/~([^\s~]{1,30})~/g, '<sub>$1</sub>');
    s = s.replace(/(^|\s)_(?!\s)(.+?)_(?=\s|$|[.,;:])/g, '$1<em>$2</em>');
    return s;
  }
  const lines = s => String(s || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  const multiline = s => lines(s).map(inline).join('<br>');

  const ALIGN_TAG = /^\[(kiri|tengah|rata|kanan)\]\s*/i;
  const ALIGN_CLASS = { kiri: 'f-left', tengah: 'f-center', rata: 'f-justify', kanan: 'f-right' };
  const IMG_DATA = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
  // "Hari/Tanggal : Senin" -> rincian yang titik duanya sejajar
  const DETAIL = /^([^:|\[>#\s][^:]{0,31}?)\s+:\s*(.*)$/;

  // Isi surat: paragraf, daftar, rincian sejajar, tabel, gambar, kutipan
  function renderBody(body, images = {}) {
    const out = [];
    const src = String(body || '').replace(/\r/g, '').split('\n');
    let para = [], list = null, quote = [], detail = [];

    const flushPara = () => {
      if (para.length) {
        let text = para.join(' '), cls = 'f-p';
        const m = text.match(ALIGN_TAG);
        if (m) { text = text.slice(m[0].length); cls += ' ' + ALIGN_CLASS[m[1].toLowerCase()]; }
        out.push(`<p class="${cls}">${inline(text)}</p>`);
      }
      para = [];
      if (quote.length) out.push(`<blockquote class="f-quote">${inline(quote.join(' '))}</blockquote>`);
      quote = [];
    };
    const flushList = () => {
      if (list) out.push(`<${list.tag} class="f-list">${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`);
      list = null;
    };
    const flushDetail = () => {
      if (detail.length) out.push(`<table class="f-detail">${detail.map(([k, v]) =>
        `<tr><td class="f-dk">${inline(k)}</td><td class="f-dc">:</td><td class="f-dv">${inline(v)}</td></tr>`).join('')}</table>`);
      detail = [];
    };
    const flush = () => { flushPara(); flushList(); flushDetail(); };

    for (let i = 0; i < src.length; i++) {
      const line = src[i].trim();
      let m;
      if (!line) { flush(); continue; }

      if ((m = line.match(/^#{1,3}\s+(.+)/))) {
        flush();
        out.push(`<p class="f-h2">${inline(m[1])}</p>`);
      } else if ((m = line.match(/^\[gambar\s*:?\s*([^\]]*)\]/i))) {
        flush();
        let cap = m[1] || '', id = '';
        const bar = cap.lastIndexOf('|');
        if (bar >= 0) { id = cap.slice(bar + 1).trim(); cap = cap.slice(0, bar).trim(); }
        const img = id && images[id];
        const pic = img && IMG_DATA.test(img.data || '')
          ? `<img class="f-img" src="${img.data}" data-img="${escapeHtml(id)}" alt="${escapeHtml(cap)}">`
          : `<div class="f-figbox">${id ? '[ gambar tidak ditemukan ]' : '[ tempat gambar ]'}</div>`;
        out.push(`<div class="f-figure">${pic}${cap ? `<p class="f-caption">${inline(cap)}</p>` : ''}</div>`);
      } else if ((m = line.match(/^>\s?(.*)/))) {
        flushList(); flushDetail();
        if (para.length) { const q = quote; quote = []; flushPara(); quote = q; }
        quote.push(m[1]);
      } else if ((m = line.match(/^\[tabel\s*:?\s*([^\]]*)\]/i))) {
        flush();
        const rows = [];
        while (i + 1 < src.length && src[i + 1].trim().startsWith('|')) {
          i++;
          const cells = src[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
          if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
          rows.push(cells);
        }
        let t = m[1].trim() ? `<p class="f-caption">${inline(m[1].trim())}</p>` : '';
        t += '<table class="f-table">';
        rows.forEach((r, ri) => {
          const tag = ri === 0 ? 'th' : 'td';
          t += '<tr>' + r.map(c => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>';
        });
        if (!rows.length) t += '<tr><td>(isi tabel dengan baris diawali tanda | )</td></tr>';
        out.push(t + '</table>');
      } else if ((m = line.match(/^[-*•]\s+(.+)/))) {
        flushPara(); flushDetail();
        if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
        list.items.push(m[1]);
      } else if ((m = line.match(/^\d+[.)]\s+(.+)/))) {
        flushPara(); flushDetail();
        if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
        list.items.push(m[1]);
      } else if ((m = line.match(DETAIL)) && m[1].trim().split(/\s+/).length <= 4) {
        flushList(); flushPara();
        detail.push([m[1].trim(), m[2]]);
      } else {
        flushList(); flushDetail();
        if (quote.length) flushPara();
        para.push(line);
      }
    }
    flush();
    return out.join('\n');
  }

  // ---------- Kop surat ----------
  const LOGO_OK = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;
  function kop(k) {
    k = k || {};
    const ls = lines(k.lines);
    if (!ls.length && !k.logo) return '';
    const logo = LOGO_OK.test(k.logo || '') ? `<img class="l-kop-img" src="${k.logo}" alt="Logo">` : '';
    const text = ls.map((l, i) => `<p class="l-kop-l${i === ls.length - 1 ? ' l-kop-main' : ''}">${escapeHtml(l)}</p>`).join('')
      + lines(k.alamat).concat(lines(k.kontak)).map(l => `<p class="l-kop-addr">${escapeHtml(l)}</p>`).join('');
    return `<table class="l-kop"><tr><td class="l-kop-logo">${logo}</td><td class="l-kop-text">${text}</td><td class="l-kop-logo"></td></tr></table><p class="l-kop-line">&nbsp;</p>`;
  }

  const ph = (text, plain) => plain ? '…………' : `<span class="l-ph">${escapeHtml(text)}</span>`;

  function signature(doc, withDate, plain) {
    const t = doc.ttd || {};
    const place = escapeHtml(doc.tempat || '');
    const date = tanggal(doc.tanggal);
    const nip = (t.nip || '').trim();
    return `<table class="l-sign-wrap"><tr><td class="l-sign-space">&nbsp;</td><td class="l-sign">
      ${withDate ? `<p>${place}${place && date ? ', ' : ''}${escapeHtml(date)}</p>` : ''}
      <p>${t.jabatan ? multiline(t.jabatan) + ',' : ph('Jabatan penanda tangan,', plain)}</p>
      <p class="l-sign-gap">&nbsp;</p>
      <p><b><u>${t.nama ? escapeHtml(t.nama) : ph('Nama Penanda Tangan', plain)}</u></b>${nip ? `<br>${/^(NIP|NIK|NIDN|NIY)\b/i.test(nip) ? '' : 'NIP. '}${escapeHtml(nip)}` : ''}</p>
    </td></tr></table>`;
  }

  // Surat lengkap. settings: pengaturan admin (kop). plain: tanpa penanda isian kosong (untuk Word)
  function render(doc, { settings = null, plain = false } = {}) {
    const S = settings || (typeof Store !== 'undefined' ? Store.getSettings() : {});
    const parts = [];
    if (doc.showKop !== false) parts.push(kop(S.kop));
    const no = doc.nomor ? escapeHtml(doc.nomor) : ph('(nomor belum diambil)', plain);
    const place = escapeHtml(doc.tempat || '');
    const date = tanggal(doc.tanggal);

    if (doc.layout === 'naskah') {
      parts.push(`<p class="l-title">${escapeHtml((doc.judul || doc.typeLabel || 'SURAT').toUpperCase())}</p>`);
      parts.push(`<p class="l-no">Nomor: ${no}</p>`);
    } else {
      const row = (k, v, right = '') => `<tr><td class="l-mk">${k}</td><td class="l-mc">:</td><td class="l-mv">${v}</td><td class="l-md">${right}</td></tr>`;
      parts.push(`<table class="l-meta">
        ${row('Nomor', no, `${place}${place && date ? ', ' : ''}${escapeHtml(date)}`)}
        ${doc.sifat && doc.sifat !== '-' ? row('Sifat', escapeHtml(doc.sifat)) : ''}
        ${row('Lampiran', escapeHtml(doc.lampiran || '-'))}
        ${row('Perihal', `<b>${doc.perihal ? inline(doc.perihal) : ph('Perihal surat', plain)}</b>`)}
      </table>`);
      const to = lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean);
      const toHtml = to.map(l => /^tempat\.?$/i.test(l) ? `<span class="l-to-place">${inline(l)}</span>` : inline(l)).join('<br>');
      parts.push(`<div class="l-to"><p>Kepada Yth.<br>${to.length ? toHtml : ph('Nama/jabatan penerima', plain)}</p></div>`);
    }

    parts.push(`<div class="l-body">${renderBody(doc.body, doc.images || {})}</div>`);
    parts.push(signature(doc, doc.layout === 'naskah', plain));
    const cc = lines(doc.tembusan);
    if (cc.length) parts.push(`<div class="l-cc"><p>Tembusan:</p><ol>${cc.map(c => `<li>${inline(c.replace(/^\d+[.)]\s*/, ''))}</li>`).join('')}</ol></div>`);
    return `<section class="f-page f-letter">${parts.join('\n')}</section>`;
  }

  // Versi teks polos (untuk ekspor .txt)
  function plainText(doc, settings) {
    const S = settings || Store.getSettings();
    const out = [];
    if (doc.showKop !== false && S.kop) out.push(...lines(S.kop.lines), ...lines(S.kop.alamat), ...lines(S.kop.kontak), '='.repeat(60), '');
    const head = `${doc.tempat || ''}${doc.tempat ? ', ' : ''}${tanggal(doc.tanggal)}`;
    if (doc.layout === 'naskah') out.push((doc.judul || '').toUpperCase(), `Nomor: ${doc.nomor || '....'}`, '');
    else {
      out.push(head, '', `Nomor    : ${doc.nomor || '....'}`);
      if (doc.sifat && doc.sifat !== '-') out.push(`Sifat    : ${doc.sifat}`);
      out.push(`Lampiran : ${doc.lampiran || '-'}`, `Perihal  : ${doc.perihal || ''}`, '', 'Kepada Yth.',
        ...lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean), '');
    }
    out.push(String(doc.body || '').replace(/\[(kiri|tengah|rata|kanan)\]\s*/gi, '').replace(/\[gambar[^\]]*\]/gi, '[gambar]'), '');
    const t = doc.ttd || {};
    if (doc.layout === 'naskah') out.push(head);
    out.push(`${t.jabatan || ''},`, '', '', '', t.nama || '', t.nip ? `NIP. ${t.nip}` : '');
    const cc = lines(doc.tembusan);
    if (cc.length) out.push('', 'Tembusan:', ...cc.map((c, i) => `${i + 1}. ${c.replace(/^\d+[.)]\s*/, '')}`));
    return out.join('\n');
  }

  const FONT_STACK = {
    'Times New Roman': '"Times New Roman", Times, serif',
    'Arial': 'Arial, Helvetica, sans-serif',
    'Calibri': 'Calibri, Carlito, "Segoe UI", sans-serif',
    'Cambria': 'Cambria, Caladea, Georgia, serif',
    'Bookman Old Style': '"Bookman Old Style", "URW Bookman", Bookman, serif',
    'Tahoma': 'Tahoma, Verdana, sans-serif',
  };

  function cssVars(f) {
    return {
      '--f-font': FONT_STACK[f.font] || `"${f.font}", serif`,
      '--f-size': f.size + 'pt', '--f-line': f.line, '--f-chsize': f.chapterSize + 'pt',
      '--f-mt': f.top + 'cm', '--f-mr': f.right + 'cm', '--f-mb': f.bottom + 'cm', '--f-ml': f.left + 'cm',
      '--f-indent': f.indent + 'cm', '--f-gap': f.gap + 'pt', '--f-align': f.align,
    };
  }
  function printCss(f) {
    return `@media print { @page { size: A4; margin: ${f.top}cm ${f.right}cm ${f.bottom}cm ${f.left}cm; } }`;
  }

  // CSS untuk berkas Word
  function wordCss(f) {
    const font = FONT_STACK[f.font] || `"${f.font}", serif`;
    const lh = Math.round(f.line * 100) + '%';
    return `
      @page Section1 { size: 21cm 29.7cm; margin: ${f.top}cm ${f.right}cm ${f.bottom}cm ${f.left}cm; }
      div.Section1 { page: Section1; }
      body, p, li, td, th { font-family: ${font}; font-size: ${f.size}pt; line-height: ${lh}; }
      p { margin: 0; }
      .f-p { text-align: ${f.align}; text-indent: ${f.indent}cm; margin: 0 0 ${f.gap}pt; }
      .f-h2 { font-weight: bold; margin: 6pt 0 ${f.gap}pt; }
      .f-list { margin-top: 0; margin-bottom: ${f.gap}pt; }
      .f-detail { border-collapse: collapse; margin: 0 0 ${f.gap}pt 1cm; }
      .f-detail td { padding: 0 4pt 0 0; vertical-align: top; }
      .f-dc { width: 10pt; }
      .f-caption { text-align: center; }
      .f-figure { text-align: center; } .f-img { max-width: 14cm; }
      .f-figbox { border: 1px dashed #999; height: 4cm; text-align: center; color: #888; }
      .f-table { border-collapse: collapse; width: 100%; }
      .f-table td, .f-table th { border: 1px solid #000; padding: 2pt 5pt; font-size: ${Math.max(8, f.size - 1)}pt; }
      .f-center { text-align: center; text-indent: 0; } .f-left { text-align: left; } .f-right { text-align: right; text-indent: 0; } .f-justify { text-align: justify; }
      .f-quote { margin: 6pt 1cm; line-height: 100%; text-align: justify; }
      .l-kop { width: 100%; border-collapse: collapse; }
      .l-kop td { vertical-align: middle; text-align: center; }
      .l-kop-logo { width: 2.6cm; } .l-kop-img { width: 2.3cm; height: auto; }
      .l-kop-l { font-weight: bold; font-size: ${f.size + 1}pt; line-height: 115%; }
      .l-kop-main { font-size: ${f.size + 4}pt; }
      .l-kop-addr { font-size: ${Math.max(8, f.size - 2)}pt; line-height: 115%; }
      .l-kop-line { border-bottom: 3pt double #000; font-size: 2pt; line-height: 2pt; margin: 2pt 0 12pt; }
      .l-meta { border-collapse: collapse; width: 100%; margin-bottom: 12pt; }
      .l-meta td { vertical-align: top; padding: 0; }
      .l-mk { width: 2.3cm; } .l-mc { width: 10pt; } .l-md { text-align: right; width: 6cm; }
      .l-to { margin: 0 0 12pt; } .l-to-place { padding-left: 1cm; }
      .l-title { text-align: center; font-weight: bold; text-decoration: underline; font-size: ${f.chapterSize}pt; margin-top: 6pt; }
      .l-no { text-align: center; margin: 0 0 18pt; }
      .l-sign-wrap { width: 100%; border-collapse: collapse; margin-top: 18pt; }
      .l-sign-space { width: 55%; } .l-sign { vertical-align: top; }
      .l-sign-gap { height: 60pt; }
      .l-cc { margin-top: 18pt; } .l-cc ol { margin-top: 0; }`;
  }

  // ---- Helper form format (dipakai workspace dan admin) ----
  const NUM_FIELDS = ['size', 'chapterSize', 'line', 'indent', 'gap', 'top', 'right', 'bottom', 'left'];
  function fillForm(form, f) {
    Store.FORMAT_FIELDS.forEach(k => { if (form.elements[k]) form.elements[k].value = f[k]; });
  }
  function readForm(form, base) {
    const f = { ...base };
    Store.FORMAT_FIELDS.forEach(k => {
      const el = form.elements[k]; if (!el) return;
      if (NUM_FIELDS.includes(k)) { const n = parseFloat(String(el.value).replace(',', '.')); if (!isNaN(n)) f[k] = n; }
      else f[k] = el.value;
    });
    return f;
  }
  const num = v => String(v).replace('.', ',');
  function describe(f) {
    return `${f.font} ${num(f.size)} pt · spasi ${num(f.line)} · margin ${num(f.top)}-${num(f.right)}-${num(f.bottom)}-${num(f.left)} cm`;
  }
  function sample(el, f) {
    el.style.cssText = `font-family:${FONT_STACK[f.font]};font-size:${f.size}pt;line-height:${f.line}`;
    el.innerHTML = `<b style="font-size:${f.chapterSize}pt;text-decoration:underline">SURAT KETERANGAN</b>
      <p style="margin:6px 0 0;text-align:${f.align};text-indent:${f.indent}cm">Contoh paragraf: ${escapeHtml(describe(f))} (atas-kanan-bawah-kiri).</p>`;
  }

  return { render, renderBody, plainText, kop, tanggal, hariTanggal, todayIso, nomor, ROMAN, BULAN, FONT_STACK, cssVars, printCss, wordCss, fillForm, readForm, describe, sample };
})();
