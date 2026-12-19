// Mengubah teks polos menjadi dokumen berformat akademik
const Formatter = (() => {
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  function refMap(doc) {
    const m = {};
    (doc.references || []).forEach(r => { m[r.key.toLowerCase()] = r; });
    return m;
  }

  function citeLabel(r) {
    const authors = (r.author || 'Anonim').split(/\s*;\s*/).filter(Boolean);
    const last = a => a.split(',')[0].trim().split(' ').slice(-1)[0];
    let name;
    if (authors.length === 1) name = last(authors[0]);
    else if (authors.length === 2) name = `${last(authors[0])} & ${last(authors[1])}`;
    else name = `${last(authors[0])} dkk.`;
    return `${name}, ${r.year || 't.t.'}`;
  }

  function inline(text, refs, used) {
    let s = escapeHtml(text);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');
    s = s.replace(/(^|\s)_(?!\s)(.+?)_(?=\s|$|[.,;:])/g, '$1<em>$2</em>');
    s = s.replace(/\[@([^\],]+)(?:,\s*([^\]]+))?\]/g, (all, key, page) => {
      const r = refs[key.trim().toLowerCase()];
      if (!r) return `<span class="cite-missing" title="Referensi '${key}' belum ada">(${key}?)</span>`;
      used.add(r.key.toLowerCase());
      return `(${escapeHtml(citeLabel(r))}${page ? ', hlm. ' + escapeHtml(page.trim()) : ''})`;
    });
    return s;
  }

  function renderChapter(ch, idx, refs, used) {
    const n = idx + 1;
    let sub = 0, subsub = 0, fig = 0, tab = 0;
    const out = [`<h1 class="f-chapter"><span>BAB ${ROMAN[n] || n}</span><br>${escapeHtml(ch.title.toUpperCase())}</h1>`];
    const lines = (ch.body || '').replace(/\r/g, '').split('\n');
    let para = [], list = null;

    const flushPara = () => {
      if (para.length) out.push(`<p class="f-p">${inline(para.join(' '), refs, used)}</p>`);
      para = [];
    };
    const flushList = () => {
      if (list) out.push(`<${list.tag} class="f-list">${list.items.map(i => `<li>${inline(i, refs, used)}</li>`).join('')}</${list.tag}>`);
      list = null;
    };
    const flush = () => { flushPara(); flushList(); };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const line = raw.trim();
      let m;
      if (!line) { flush(); continue; }

      if ((m = line.match(/^###\s+(.+)/))) {
        flush(); subsub++;
        out.push(`<h3 class="f-h3">${n}.${sub || 1}.${subsub}&nbsp;&nbsp;${inline(m[1], refs, used)}</h3>`);
      } else if ((m = line.match(/^##?\s+(.+)/))) {
        flush(); sub++; subsub = 0;
        out.push(`<h2 class="f-h2">${n}.${sub}&nbsp;&nbsp;${inline(m[1], refs, used)}</h2>`);
      } else if ((m = line.match(/^\[gambar\s*:?\s*([^\]]*)\]/i))) {
        flush(); fig++;
        out.push(`<div class="f-figure"><div class="f-figbox">[ tempat gambar ]</div><p class="f-caption">Gambar ${n}.${fig} ${inline(m[1] || '', refs, used)}</p></div>`);
      } else if ((m = line.match(/^\[tabel\s*:?\s*([^\]]*)\]/i))) {
        flush(); tab++;
        const rows = [];
        while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
          i++;
          const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
          if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue; // baris pemisah gaya markdown
          rows.push(cells);
        }
        let t = `<p class="f-caption">Tabel ${n}.${tab} ${inline(m[1] || '', refs, used)}</p><table class="f-table">`;
        rows.forEach((r, ri) => {
          const tag = ri === 0 ? 'th' : 'td';
          t += '<tr>' + r.map(c => `<${tag}>${inline(c, refs, used)}</${tag}>`).join('') + '</tr>';
        });
        if (!rows.length) t += '<tr><td>(isi tabel dengan baris diawali tanda | )</td></tr>';
        out.push(t + '</table>');
      } else if ((m = line.match(/^[-*•]\s+(.+)/))) {
        flushPara();
        if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
        list.items.push(m[1]);
      } else if ((m = line.match(/^\d+[.)]\s+(.+)/))) {
        flushPara();
        if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
        list.items.push(m[1]);
      } else {
        flushList();
        para.push(line);
      }
    }
    flush();
    return out.join('\n');
  }

  function formatRef(r) {
    const authors = (r.author || 'Anonim').split(/\s*;\s*/).filter(Boolean);
    let a = authors.join(', ');
    if (authors.length > 1) a = authors.slice(0, -1).join(', ') + ', & ' + authors[authors.length - 1];
    let s = `${escapeHtml(a)}. (${escapeHtml(r.year || 't.t.')}). <em>${escapeHtml(r.title || '')}</em>.`;
    if (r.publisher) s += ` ${escapeHtml(r.publisher)}.`;
    if (r.url) s += ` ${escapeHtml(r.url)}`;
    return s;
  }

  // logo hanya diterima sebagai gambar data: (diunggah admin)
  function logoHtml(inst) {
    const ok = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(inst.logo || '');
    return ok ? `<img class="f-cover-img" src="${inst.logo}" alt="Logo">` : '<div class="f-cover-logo">LOGO<br>KAMPUS</div>';
  }

  function cover(doc, institution) {
    const inst = institution || (typeof Store !== 'undefined' ? Store.getSettings().institution : null) || {};
    return `<section class="f-page f-cover">
      <p class="f-cover-type">${escapeHtml((doc.typeLabel || '').toUpperCase())}</p>
      <h1 class="f-cover-title">${escapeHtml((doc.title || '').toUpperCase())}</h1>
      ${logoHtml(inst)}
      <p class="f-cover-by">Disusun oleh:</p>
      <p class="f-cover-name"><strong>${escapeHtml(doc.author || 'Nama Mahasiswa')}</strong><br>${escapeHtml(doc.nim || 'NIM')}</p>
      ${doc.advisor ? `<p class="f-cover-by">Dosen Pembimbing:<br><strong>${escapeHtml(doc.advisor)}</strong></p>` : ''}
      <p class="f-cover-inst">${escapeHtml((doc.prodi || 'Program Studi').toUpperCase())}<br>${escapeHtml((inst.faculty || '').toUpperCase())}${inst.university ? '<br>' + escapeHtml(inst.university.toUpperCase()) : ''}<br>${escapeHtml(doc.year || '')}</p>
    </section>`;
  }

  // Menghasilkan HTML seluruh dokumen. onlyChapter: render satu bab saja (untuk pratinjau cepat)
  function render(doc, { withCover = true, onlyChapter = null, institution = null } = {}) {
    const refs = refMap(doc);
    const used = new Set();
    const parts = [];
    if (withCover && onlyChapter == null) parts.push(cover(doc, institution));
    doc.chapters.forEach((ch, i) => {
      const html = renderChapter(ch, i, refs, used);
      if (onlyChapter == null || onlyChapter === i) parts.push(`<section class="f-page" data-chapter="${i}">${html}</section>`);
    });
    if (onlyChapter == null) {
      const list = (doc.references || []).filter(r => used.has(r.key.toLowerCase()))
        .sort((a, b) => (a.author || '').localeCompare(b.author || ''));
      if (list.length) {
        parts.push(`<section class="f-page"><h1 class="f-chapter">DAFTAR PUSTAKA</h1>${list.map(r => `<p class="f-ref">${formatRef(r)}</p>`).join('')}</section>`);
      }
    }
    return parts.join('\n');
  }

  // Daftar isi (outline) untuk navigasi samping
  function outline(ch) {
    const items = [];
    let sub = 0, subsub = 0;
    (ch.body || '').split('\n').forEach((l, line) => {
      let m;
      if ((m = l.match(/^###\s+(.+)/))) { subsub++; items.push({ level: 3, num: `${sub || 1}.${subsub}`, text: m[1], line }); }
      else if ((m = l.match(/^##?\s+(.+)/))) { sub++; subsub = 0; items.push({ level: 2, num: `${sub}`, text: m[1], line }); }
    });
    return items;
  }

  const FONT_STACK = {
    'Times New Roman': '"Times New Roman", Times, serif',
    'Arial': 'Arial, Helvetica, sans-serif',
    'Calibri': 'Calibri, Carlito, "Segoe UI", sans-serif',
    'Cambria': 'Cambria, Caladea, Georgia, serif',
    'Georgia': 'Georgia, serif',
    'Book Antiqua': '"Book Antiqua", Palatino, "Palatino Linotype", serif',
  };

  // Variabel CSS untuk pratinjau di layar
  function cssVars(f) {
    return {
      '--f-font': FONT_STACK[f.font] || `"${f.font}", serif`,
      '--f-size': f.size + 'pt', '--f-line': f.line, '--f-chsize': f.chapterSize + 'pt',
      '--f-mt': f.top + 'cm', '--f-mr': f.right + 'cm', '--f-mb': f.bottom + 'cm', '--f-ml': f.left + 'cm',
      '--f-indent': f.indent + 'cm', '--f-gap': f.gap + 'pt', '--f-align': f.align,
    };
  }

  // Aturan @page untuk cetak / PDF
  function printCss(f) {
    return `@media print { @page { size: A4; margin: ${f.top}cm ${f.right}cm ${f.bottom}cm ${f.left}cm; } }`;
  }

  // CSS lengkap untuk berkas Word
  function wordCss(f) {
    const font = FONT_STACK[f.font] || `"${f.font}", serif`;
    const lh = Math.round(f.line * 100) + '%';
    return `
      @page Section1 { size: 21cm 29.7cm; margin: ${f.top}cm ${f.right}cm ${f.bottom}cm ${f.left}cm; }
      div.Section1 { page: Section1; }
      body, p, li, td, th { font-family: ${font}; font-size: ${f.size}pt; line-height: ${lh}; }
      .f-page { page-break-after: always; }
      .f-chapter { text-align: center; font-size: ${f.chapterSize}pt; font-weight: bold; margin: 0 0 24pt; line-height: ${lh}; }
      .f-h2, .f-h3 { font-size: ${f.size}pt; font-weight: bold; margin: 12pt 0 6pt; line-height: ${lh}; }
      .f-p { text-align: ${f.align}; text-indent: ${f.indent}cm; margin: 0 0 ${f.gap}pt; }
      .f-list { margin: 0 0 ${f.gap}pt ${f.indent}cm; }
      .f-caption { text-align: center; }
      .f-figbox { border: 1px dashed #999; height: 5cm; text-align: center; color: #888; }
      .f-table { border-collapse: collapse; width: 100%; }
      .f-table td, .f-table th { border: 1px solid #000; padding: 3pt 6pt; font-size: ${Math.max(8, f.size - 1)}pt; }
      .f-ref { margin-left: 1.25cm; text-indent: -1.25cm; text-align: ${f.align}; }
      .f-cover { text-align: center; }
      .f-cover-title { font-size: ${f.chapterSize}pt; }
      .f-cover-logo { margin: 36pt auto; color: #999; }
      .f-cover-img { width: 4cm; height: auto; margin: 24pt auto; }
      .cite-missing { background: #ffe9b3; }`;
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
    el.innerHTML = `<b style="font-size:${f.chapterSize}pt">BAB I PENDAHULUAN</b>
      <p style="margin:6px 0 0;text-align:${f.align};text-indent:${f.indent}cm">Contoh paragraf: ${escapeHtml(describe(f))} (atas-kanan-bawah-kiri).</p>`;
  }

  return { render, outline, ROMAN, citeLabel, FONT_STACK, cssVars, printCss, wordCss, fillForm, readForm, describe, sample };
})();
