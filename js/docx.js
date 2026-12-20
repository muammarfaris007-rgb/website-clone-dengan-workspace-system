// Ekspor Word (.docx) asli dari pratinjau surat.
// Tata letak dibaca dari halaman yang sudah tampil (posisi, lebar kolom, jarak antarbaris, huruf, warna, garis),
// lalu ditulis sebagai WordprocessingML. Hasilnya sama dengan pratinjau dan bisa diedit biasa di Word.
const DocxExport = (() => {
  const PX_TW = 15;                       // 1px CSS (1/96 inci) = 15 twip
  const PX_EMU = 9525;                    // 1px = 9525 EMU
  const tw = px => Math.max(0, Math.round(px * PX_TW));
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- ZIP (tanpa kompresi) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), chunks = [], central = [];
    let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    files.forEach(f => {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      const local = new Uint8Array([...u32(0x04034b50), ...common]);
      chunks.push(local, name, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += local.length + name.length + data.length;
    });
    const cdSize = central.reduce((a, c) => a + c.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), ...u16(0)]);
    return new Blob([...chunks, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  // ---------- Gambar ----------
  function dataBytes(url) {
    const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function toPng(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 1; c.height = img.naturalHeight || 1;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  }
  // teks kaligrafi (Bismillah) jadi gambar supaya tampil sama walau huruf Arabnya tidak ada di komputer penerima
  function textToPng(el) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), scale = 4;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const text = el.textContent.trim();
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    const w = Math.ceil(probe.measureText(text).width) + 4, h = Math.ceil(r.height);
    const c = document.createElement('canvas');
    c.width = w * scale; c.height = h * scale;
    const g = c.getContext('2d');
    g.scale(scale, scale);
    g.font = font; g.fillStyle = cs.color; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillText(text, w / 2, h / 2);
    return { url: c.toDataURL('image/png'), w, h };
  }

  function build(root, { format }) {
    const media = [];
    const rels = [];
    let relTarget = rels;   // gambar di kepala halaman (kop) punya daftar relasinya sendiri
    let docPrId = 1;
    const addImage = url => {
      const m = /^data:image\/(png|jpe?g|gif);/i.exec(url);
      const ext = m ? (m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase()) : 'png';
      const n = media.length + 1, name = `image${n}.${ext === 'jpeg' ? 'jpg' : ext}`;
      media.push({ name: 'word/media/' + name, data: dataBytes(url) });
      const id = 'rIdImg' + n;
      relTarget.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
      return id;
    };
    const imgUrl = img => /^data:image\/(png|jpe?g|gif);/i.test(img.src) ? img.src : toPng(img);
    // srcRect: potongan (crop) bila gambar lebih besar dari bingkainya
    function cropOf(img) {
      const box = img.parentElement, bs = box && getComputedStyle(box);
      if (!box || bs.overflow !== 'hidden') return '';
      const a = img.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (!a.width || !a.height) return '';
      const p = v => Math.max(0, Math.round(v * 100000));
      const l = p((b.left - a.left) / a.width), t = p((b.top - a.top) / a.height), r = p((a.right - b.right) / a.width), btm = p((a.bottom - b.bottom) / a.height);
      return l || t || r || btm ? `<a:srcRect l="${l}" t="${t}" r="${r}" b="${btm}"/>` : '';
    }
    const pic = (rid, cx, cy, crop, name) => `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${esc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/>${crop ? crop : ''}<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    function inlineDrawing(url, wPx, hPx, crop) {
      const rid = addImage(url), cx = Math.round(wPx * PX_EMU), cy = Math.round(hPx * PX_EMU), id = docPrId++;
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Gambar ${id}"/><wp:cNvGraphicFramePr/>${pic(rid, cx, cy, crop, 'Gambar ' + id)}</wp:inline></w:drawing></w:r>`;
    }
    function anchorDrawing(url, wPx, hPx, xPx, yPx, behind, crop) {
      const rid = addImage(url), cx = Math.round(wPx * PX_EMU), cy = Math.round(hPx * PX_EMU), id = docPrId++;
      return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${behind ? 1 : 251660000 + id}" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${Math.round(xPx * PX_EMU)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${Math.round(yPx * PX_EMU)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Gambar ${id}"/><wp:cNvGraphicFramePr/>${pic(rid, cx, cy, crop, 'Gambar ' + id)}</wp:anchor></w:drawing></w:r>`;
    }

    // ---------- Gaya teks ----------
    const hex = c => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c); if (!m || (m[4] != null && +m[4] === 0)) return null; return [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase(); };
    const family = f => String(f).split(',')[0].trim().replace(/^["']|["']$/g, '');
    function decoOf(el, stop) {
      let u = false, s = false;
      for (let e = el; e && e !== stop.parentElement; e = e.parentElement) {
        const d = getComputedStyle(e).textDecorationLine || '';
        if (d.includes('underline')) u = true;
        if (d.includes('line-through')) s = true;
        if (e === stop) break;
      }
      return { u, s };
    }
    function rPr(el, block) {
      const cs = getComputedStyle(el), f = family(cs.fontFamily), sz = Math.round(parseFloat(cs.fontSize) * 0.75 * 2);
      const d = decoOf(el, block), col = hex(cs.color);
      return `<w:rPr><w:rFonts w:ascii="${esc(f)}" w:hAnsi="${esc(f)}" w:cs="${esc(f)}"/>${+cs.fontWeight >= 600 ? '<w:b/><w:bCs/>' : ''}${cs.fontStyle === 'italic' ? '<w:i/><w:iCs/>' : ''}${d.s ? '<w:strike/>' : ''}${col && col !== '000000' ? `<w:color w:val="${col}"/>` : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${d.u ? '<w:u w:val="single"/>' : ''}${cs.verticalAlign === 'super' ? '<w:vertAlign w:val="superscript"/>' : cs.verticalAlign === 'sub' ? '<w:vertAlign w:val="subscript"/>' : ''}</w:rPr>`;
    }
    const BSTYLE = { solid: 'single', double: 'double', dashed: 'dashed', dotted: 'dotted' };
    function border(cs, side, tag) {
      const st = cs[`border${side}Style`], w = parseFloat(cs[`border${side}Width`]) || 0;
      if (!BSTYLE[st] || w <= 0) return '';
      const sz = Math.max(2, Math.min(96, Math.round(st === 'double' ? w * 2 : w * 6)));
      return `<w:${tag} w:val="${BSTYLE[st]}" w:sz="${sz}" w:space="0" w:color="${hex(cs[`border${side}Color`]) || '000000'}"/>`;
    }
    const hidden = el => { const cs = getComputedStyle(el); return cs.display === 'none' || cs.visibility === 'hidden'; };
    const isAbs = el => el.nodeType === 1 && getComputedStyle(el).position === 'absolute';
    const isBlockEl = el => el.nodeType === 1 && !isAbs(el) && /^(block|list-item|table|flex|grid|flow-root)$/.test(getComputedStyle(el).display);
    // isi yang mengalir (teks atau gambar biasa); gambar posisi bebas (logo depan/belakang, ttd, stempel) tidak dihitung
    const absInside = (n, stop) => { for (let e = n; e && e !== stop; e = e.parentElement) if (isAbs(e)) return true; return false; };
    const hasContent = el => !!(el.textContent.trim() || [...el.querySelectorAll('img')].some(i => !absInside(i, el)));

    // ---------- Penulis blok ----------
    // ctx: { left, right (px batas wadah), prevBottom (px), out: [], anchors: [] }
    function emitParagraph(ctx, el, runsXml, opts = {}) {
      const r = opts.rect || el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const before = Math.max(0, r.top - ctx.prevBottom);
      const align = opts.alignLeft ? 'left' : { center: 'center', right: 'right', end: 'right', justify: 'both' }[cs.textAlign] || 'left';
      const indL = Math.max(0, (opts.left != null ? opts.left : r.left + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0)) - ctx.left);
      const indR = opts.right != null ? Math.max(0, ctx.right - opts.right) : Math.max(0, ctx.right - (r.right - (parseFloat(cs.paddingRight) || 0)));
      const ti = parseFloat(cs.textIndent) || 0;
      const lh = parseFloat(cs.lineHeight);
      const line = opts.exact != null ? `w:line="${Math.max(2, tw(opts.exact))}" w:lineRule="exact"`
        : Number.isFinite(lh) ? `w:line="${tw(lh)}" w:lineRule="${opts.atLeast ? 'atLeast' : 'exact'}"` : 'w:line="240" w:lineRule="auto"';
      const bdr = opts.borders ? ['Top', 'Bottom'].map(s => border(cs, s, s.toLowerCase())).join('') : '';
      let anchorsXml = '';
      if (ctx.anchors.length) {
        const top = r.top;
        anchorsXml = ctx.anchors.map(a => anchorDrawing(a.url, a.w, a.h, a.x - ctx.left, a.y - top, a.behind, a.crop)).join('');
        ctx.anchors = [];
      }
      const pb = ctx.pageBreak ? '<w:pageBreakBefore/>' : ''; ctx.pageBreak = false;
      const mark = opts.markSize ? `<w:rPr><w:sz w:val="${opts.markSize}"/><w:szCs w:val="${opts.markSize}"/></w:rPr>` : '';
      ctx.out.push(`<w:p><w:pPr>${pb}${bdr ? `<w:pBdr>${bdr}</w:pBdr>` : ''}<w:spacing w:before="${tw(before)}" w:after="0" ${line}/><w:ind w:left="${tw(indL)}" w:right="${tw(indR)}"${ti > 0 ? ` w:firstLine="${tw(ti)}"` : ti < 0 ? ` w:hanging="${tw(-ti)}"` : ''}/><w:jc w:val="${align}"/>${mark}</w:pPr>${anchorsXml}${runsXml}</w:p>`);
      ctx.prevBottom = r.bottom;
    }

    // potongan teks inline -> run
    function runs(node, block, state) {
      let xml = '';
      node.childNodes.forEach(n => {
        if (n.nodeType === 3) {
          let t = n.nodeValue.replace(/[\t\n\r ]+/g, ' ');
          if (getComputedStyle(n.parentElement).whiteSpace.startsWith('pre')) t = n.nodeValue;
          if (state.atStart) t = t.replace(/^ +/, '');
          if (!t) return;
          state.atStart = t.endsWith(' ');
          const tt = getComputedStyle(n.parentElement).textTransform;
          if (tt === 'uppercase') t = t.toUpperCase();
          xml += `<w:r>${rPr(n.parentElement, block)}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
        } else if (n.nodeType === 1) {
          if (hidden(n)) return;
          if (isAbs(n)) { collectAnchors(n, state.ctx); return; }
          if (n.tagName === 'BR') { xml += '<w:r><w:br/></w:r>'; state.atStart = true; return; }
          if (n.tagName === 'IMG') {
            const r = n.getBoundingClientRect();
            if (r.width && r.height) xml += inlineDrawing(imgUrl(n), r.width, r.height, cropOf(n));
            state.atStart = false; return;
          }
          const cs = getComputedStyle(n);
          if (cs.display === 'inline-block' && parseFloat(cs.paddingLeft) > 0) {
            const sp = Math.round(parseFloat(cs.paddingLeft) / (parseFloat(cs.fontSize) * 0.25));
            xml += `<w:r>${rPr(n, block)}<w:t xml:space="preserve">${' '.repeat(sp)}</w:t></w:r>`;
          }
          xml += runs(n, block, state);
        }
      });
      return xml;
    }

    function collectAnchors(el, ctx) {
      const imgs = el.tagName === 'IMG' ? [el] : [...el.querySelectorAll('img')];
      const behind = /behind/.test(el.className) || getComputedStyle(el).zIndex === '0';
      imgs.forEach(img => {
        const box = el.tagName === 'IMG' ? img.getBoundingClientRect() : el.getBoundingClientRect();
        if (!box.width || !box.height) return;
        ctx.anchors.push({ url: imgUrl(img), w: box.width, h: box.height, x: box.left, y: box.top, behind, crop: el.tagName === 'IMG' ? '' : cropOf(img) });
      });
    }

    function blockFlow(container, ctx) {
      // anak-anak inline yang berurutan dikumpulkan menjadi satu paragraf tanpa nama
      let inlineRun = [];
      const flushInline = () => {
        if (!inlineRun.length) return;
        const nodes = inlineRun; inlineRun = [];
        if (!nodes.some(n => n.nodeType === 3 ? n.nodeValue.trim() : n.nodeType === 1 && (hasContent(n) || n.tagName === 'IMG'))) return;
        const range = document.createRange();
        range.setStartBefore(nodes[0]); range.setEndAfter(nodes[nodes.length - 1]);
        const rect = range.getBoundingClientRect();
        const state = { atStart: true, ctx };
        const xml = runs({ childNodes: nodes }, container, state);
        const big = nodes.some(n => n.nodeType === 1 && (n.tagName === 'IMG' || n.querySelector('img')));
        emitParagraph(ctx, container, xml, { rect, left: ctx.left, right: ctx.right, atLeast: big });
      };
      container.childNodes.forEach(n => {
        if (n.nodeType === 1 && (hidden(n) || n.classList.contains('l-kop-ghost') || n.classList.contains('pg-mark'))) return;
        if (n.nodeType === 1 && isAbs(n)) { collectAnchors(n, ctx); return; }
        if (n.nodeType === 1 && isBlockEl(n)) { flushInline(); block(n, ctx); }
        else if (n.nodeType === 3 || n.nodeType === 1) inlineRun.push(n);
      });
      flushInline();
    }

    function block(el, ctx) {
      const cs = getComputedStyle(el);
      if (el.tagName === 'IMG') {
        // gambar berdiri sendiri (logo di sel kop): ukuran dan letak dari bingkainya bila dipangkas
        const crop = cropOf(el), box = (crop ? el.parentElement : el).getBoundingClientRect();
        if (!box.width || !box.height) return;
        const holder = el.parentElement;
        return emitParagraph(ctx, holder, inlineDrawing(imgUrl(el), box.width, box.height, crop), { rect: box, left: box.left, right: ctx.right, exact: box.height, alignLeft: true });
      }
      if (cs.display === 'table' || el.tagName === 'TABLE') return table(el, ctx);
      // teks Arab kaligrafi -> gambar
      if (el.classList.contains('l-bismillah') && !el.querySelector('img') && el.textContent.trim()) {
        const g = textToPng(el), r = el.getBoundingClientRect();
        return emitParagraph(ctx, el, inlineDrawing(g.url, g.w, g.h, ''), { rect: r, exact: r.height });
      }
      if (el.tagName === 'UL' || el.tagName === 'OL') return list(el, ctx);
      const kids = [...el.childNodes].filter(n => !(n.nodeType === 1 && hidden(n)));
      const hasBlockKid = kids.some(n => n.nodeType === 1 && isBlockEl(n));
      if (!hasBlockKid) {
        const r = el.getBoundingClientRect();
        if (!hasContent(el)) {
          // ruang kosong / garis (garis kop, garis pembatas, ruang tanda tangan)
          kids.filter(n => n.nodeType === 1 && isAbs(n)).forEach(n => collectAnchors(n, ctx));
          const hasBorder = ['Top', 'Bottom'].some(s => BSTYLE[cs[`border${s}Style`]] && parseFloat(cs[`border${s}Width`]) > 0);
          if (!r.height && !hasBorder && !ctx.anchors.length) return;
          const h = Math.max(1, r.height - (parseFloat(cs.borderTopWidth) || 0) - (parseFloat(cs.borderBottomWidth) || 0));
          return emitParagraph(ctx, el, '', { rect: r, exact: h, borders: hasBorder, markSize: 2 });
        }
        const state = { atStart: true, ctx };
        const xml = runs(el, el, state);
        const big = [...el.querySelectorAll('*')].some(e => parseFloat(getComputedStyle(e).fontSize) > parseFloat(cs.fontSize) + 0.5) || [...el.querySelectorAll('img')].some(i => !absInside(i, el));
        const bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
        const rect = { top: r.top + bt, bottom: r.bottom, left: r.left, right: r.right };
        return emitParagraph(ctx, el, xml, { rect, atLeast: big, borders: bt + bb > 0 });
      }
      // wadah (div): isi diteruskan; indentasi dihitung dari posisi tiap paragraf terhadap batas wadah luar
      blockFlow(el, ctx);
    }

    function list(el, ctx) {
      const ordered = el.tagName === 'OL';
      let n = Number(el.getAttribute('start')) || 1;
      [...el.children].forEach(li => {
        if (li.tagName !== 'LI' || hidden(li)) return;
        const r = li.getBoundingClientRect();
        const cs = getComputedStyle(li);
        const marker = ordered ? `${n++}.` : '•';
        const hang = Math.min(r.left - ctx.left, parseFloat(getComputedStyle(el).paddingLeft) || 24);
        const state = { atStart: true, ctx };
        const xml = `<w:r>${rPr(li, li)}<w:t xml:space="preserve">${marker}</w:t></w:r><w:r>${rPr(li, li)}<w:tab/></w:r>` + runs(li, li, state);
        const before = Math.max(0, r.top - ctx.prevBottom);
        const align = { center: 'center', right: 'right', justify: 'both' }[cs.textAlign] || 'left';
        const lh = parseFloat(cs.lineHeight);
        const left = tw(r.left - ctx.left);
        ctx.out.push(`<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="${left}"/></w:tabs><w:spacing w:before="${tw(before)}" w:after="0" ${Number.isFinite(lh) ? `w:line="${tw(lh)}" w:lineRule="atLeast"` : ''}/><w:ind w:left="${left}" w:right="${tw(Math.max(0, ctx.right - r.right))}" w:hanging="${tw(hang)}"/><w:jc w:val="${align}"/></w:pPr>${xml}</w:p>`);
        ctx.prevBottom = r.bottom;
      });
    }

    function table(el, ctx) {
      const tr = el.getBoundingClientRect();
      const rows = [...el.rows].filter(r => !hidden(r));
      if (!rows.length) return;
      // kolom grid dari tepi kiri/kanan semua sel
      const q = v => Math.round(v * 4) / 4;
      const edges = new Set([q(tr.left), q(tr.right)]);
      rows.forEach(r => [...r.cells].forEach(c => { const b = c.getBoundingClientRect(); edges.add(q(b.left)); edges.add(q(b.right)); }));
      const xs = [...edges].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] >= 1);
      const colIdx = x => { let best = 0, d = Infinity; xs.forEach((v, i) => { if (Math.abs(v - x) < d) { d = Math.abs(v - x); best = i; } }); return best; };
      const grid = xs.slice(1).map((x, i) => tw(x - xs[i]));
      // tabel selebar isinya: kolom terakhir diberi kelonggaran kecil (Word/LibreOffice mengukur huruf sedikit lebih lebar)
      const slack = ctx.right - tr.right > 2 ? Math.min(120, tw(ctx.right - tr.right)) : 0;
      if (grid.length) grid[grid.length - 1] += slack;
      const before = Math.max(0, tr.top - ctx.prevBottom);
      if (ctx.pageBreak || before > 0.5) {
        // jarak sebelum tabel (dan pindah halaman) lewat paragraf kecil
        ctx.out.push(`<w:p><w:pPr>${ctx.pageBreak ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0" w:line="${Math.max(2, tw(before))}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`);
        ctx.pageBreak = false;
      }
      let xml = `<w:tbl><w:tblPr><w:tblW w:w="${tw(tr.width) + slack}" w:type="dxa"/><w:tblInd w:w="${tw(tr.left - ctx.left)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>${grid.map(g => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>`;
      const spanDown = {}; // kolom grid -> sisa baris rowspan
      rows.forEach(row => {
        xml += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
        const cells = [...row.cells].filter(c => !hidden(c)).map(c => ({ c, b: c.getBoundingClientRect() }));
        let col = 0;
        const emitMerged = upto => {
          while (col < upto && spanDown[col]) {
            const s = spanDown[col]; s.left--;
            xml += `<w:tc><w:tcPr><w:tcW w:w="${s.w}" w:type="dxa"/>${s.span > 1 ? `<w:gridSpan w:val="${s.span}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`;
            const span = s.span; if (!s.left) delete spanDown[col]; col += span;
          }
        };
        cells.forEach(({ c, b }) => {
          const a = colIdx(b.left), z = Math.max(a + 1, colIdx(b.right));
          emitMerged(a);
          col = z;
          const cs = getComputedStyle(c);
          const span = z - a, w = grid.slice(a, z).reduce((x, y) => x + y, 0);
          const rs = c.rowSpan > 1 ? c.rowSpan : 1;
          if (rs > 1) spanDown[a] = { left: rs - 1, span, w };
          const bd = [['Top', 'top'], ['Left', 'left'], ['Bottom', 'bottom'], ['Right', 'right']].map(([s, t]) => border(cs, s, t)).join('');
          const bg = hex(cs.backgroundColor);
          const padPx = { Top: parseFloat(cs.paddingTop) || 0, Left: parseFloat(cs.paddingLeft) || 0, Bottom: parseFloat(cs.paddingBottom) || 0, Right: parseFloat(cs.paddingRight) || 0 };
          // sel yang tidak boleh terlipat dan pas sekali: ambil sedikit dari ruang padding-nya,
          // karena pembulatan ukuran huruf di Word bisa membuat teks terlipat
          if (cs.whiteSpace.startsWith('nowrap') && (c.textContent.trim())) {
            const rg = document.createRange(); rg.selectNodeContents(c);
            const slack = b.width - rg.getBoundingClientRect().width - padPx.Left - padPx.Right;
            const need = Math.max(0, 3 - slack), side = padPx.Left >= padPx.Right ? 'Left' : 'Right';
            padPx[side] = Math.max(0, padPx[side] - need);
          }
          const pad = ['Top', 'Left', 'Bottom', 'Right'].map(s => `<w:${s.toLowerCase()} w:w="${tw(padPx[s])}" w:type="dxa"/>`).join('');
          const va = { middle: 'center', bottom: 'bottom' }[cs.verticalAlign] || 'top';
          const cctx = {
            left: b.left + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0),
            right: b.right - (parseFloat(cs.borderRightWidth) || 0) - (parseFloat(cs.paddingRight) || 0),
            prevBottom: b.top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0),
            out: [], anchors: [], pageBreak: false,
          };
          blockFlow(c, cctx);
          if (cctx.anchors.length) emitParagraph(cctx, c, '', { rect: { top: cctx.prevBottom, bottom: cctx.prevBottom, left: cctx.left, right: cctx.right }, exact: 1, markSize: 2 });
          let inner = cctx.out.join('');
          // sisa ruang di bawah isi sel (mis. jarak bawah tabel penetapan) tetap dijaga
          const rest = b.bottom - (parseFloat(cs.borderBottomWidth) || 0) - (parseFloat(cs.paddingBottom) || 0) - cctx.prevBottom;
          if (va === 'top' && rest > 1.5 && inner) inner += `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${tw(rest)}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`;
          else if (!inner || /<\/w:tbl>$/.test(inner)) inner += '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';
          xml += `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${rs > 1 ? '<w:vMerge w:val="restart"/>' : ''}${bd ? `<w:tcBorders>${bd}</w:tcBorders>` : ''}${bg && bg !== 'FFFFFF' ? `<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>` : ''}${cs.whiteSpace.startsWith('nowrap') ? '<w:noWrap/>' : ''}<w:tcMar>${pad}</w:tcMar><w:vAlign w:val="${va}"/></w:tcPr>${inner}</w:tc>`;
        });
        emitMerged(grid.length);
        xml += '</w:tr>';
      });
      ctx.out.push(xml + '</w:tbl>');
      ctx.prevBottom = tr.bottom;
    }

    // ---------- Halaman ----------
    const pages = [...root.querySelectorAll('.f-page')];
    const out = [];
    pages.forEach((page, i) => {
      const r = page.getBoundingClientRect(), cs = getComputedStyle(page);
      const ctx = {
        left: r.left + parseFloat(cs.paddingLeft), right: r.right - parseFloat(cs.paddingRight),
        prevBottom: r.top + parseFloat(cs.paddingTop), out, anchors: [], pageBreak: i > 0,
      };
      // halaman lampiran: tempat kop bayangan diisi kepala halaman Word, jadi isi mulai tepat di bawahnya
      const ghost = page.querySelector(':scope > .l-kop-ghost');
      if (ghost && ghost.nextElementSibling) ctx.prevBottom = ghost.nextElementSibling.getBoundingClientRect().top;
      blockFlow(page, ctx);
      if (ctx.anchors.length) emitParagraph(ctx, page, '', { rect: { top: ctx.prevBottom, bottom: ctx.prevBottom, left: ctx.left, right: ctx.right }, exact: 1 });
    });
    // kop untuk halaman 2 dst. = kepala halaman Word (halaman pertama memakai kop di badan surat, dengan Bismillah)
    let headerXml = '';
    const hdrRels = [];
    const kopBlock = pages[0] && pages[0].querySelector(':scope > .l-kop-block');
    if (kopBlock) {
      const r = pages[0].getBoundingClientRect(), cs = getComputedStyle(pages[0]), kb = kopBlock.getBoundingClientRect();
      const hctx = { left: r.left + parseFloat(cs.paddingLeft), right: r.right - parseFloat(cs.paddingRight), prevBottom: kb.top, out: [], anchors: [], pageBreak: false };
      relTarget = hdrRels;
      blockFlow(kopBlock, hctx);
      relTarget = rels;
      const next = kopBlock.nextElementSibling;
      const gap = next ? Math.max(0, next.getBoundingClientRect().top - kb.bottom) : 12;
      hctx.out.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.max(2, tw(gap))}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`);
      headerXml = hctx.out.join('');
    }
    const f = format;
    const m = v => Math.round(v * 567);
    const paper = Formatter.paperOf(f);
    const fontName = family(getComputedStyle(pages[0] || root).fontFamily);
    const hdrRefs = headerXml ? '<w:headerReference w:type="default" r:id="rIdHdr1"/><w:headerReference w:type="first" r:id="rIdHdr2"/>' : '';
    const body = out.join('') + `<w:sectPr>${hdrRefs}<w:pgSz w:w="${m(paper.w)}" w:h="${m(paper.h)}"/><w:pgMar w:top="${m(f.top)}" w:right="${m(f.right)}" w:bottom="${m(f.bottom)}" w:left="${m(f.left)}" w:header="${headerXml ? m(f.top) : 567}" w:footer="567" w:gutter="0"/>${headerXml ? '<w:titlePg/>' : ''}</w:sectPr>`;

    const NS = 'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const sz = Math.round(f.size * 2);
    const files = [
      { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>${headerXml ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}</Types>` },
      { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
      { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${headerXml ? '<Relationship Id="rIdHdr1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdHdr2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/>' : ''}${rels.join('')}</Relationships>` },
      ...(headerXml ? [
        { name: 'word/header1.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${headerXml}</w:hdr>` },
        { name: 'word/_rels/header1.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hdrRels.join('')}</Relationships>` },
        { name: 'word/header2.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p></w:hdr>` },
      ] : []),
      { name: 'word/styles.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(fontName)}" w:hAnsi="${esc(fontName)}" w:cs="${esc(fontName)}" w:eastAsia="${esc(fontName)}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>` },
      { name: 'word/settings.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:doNotUseHTMLParagraphAutoSpacing/><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>` },
      { name: 'word/document.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}</w:body></w:document>` },
      ...media,
    ];
    return zip(files);
  }

  // Render surat di wadah tersembunyi berukuran A4 asli (skala 1), lalu baca tata letaknya
  async function fromDoc(html, cssVars, format) {
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = `position:absolute;left:-10000px;top:0;width:${Formatter.paperOf(format).w}cm;pointer-events:none;`;
    Object.entries(cssVars).forEach(([k, v]) => host.style.setProperty(k, v));
    host.innerHTML = html;
    document.body.appendChild(host);
    try {
      await Promise.all([...host.querySelectorAll('img')].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      host.querySelectorAll('.f-page').forEach(p => { p.style.minHeight = '0'; p.style.boxShadow = 'none'; p.style.margin = '0'; });
      return build(host, { format });
    } finally { host.remove(); }
  }

  return { fromDoc, build, zip, crc32 };
})();
