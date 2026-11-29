// Lector de .docx que conserva la posicion horizontal de cada caracter (en twips), calculada con
// la fuente real de cada tramo. Con eso se puede re-alinear un acorde que el autor ubico a ojo
// con una fuente proporcional.
import { unzipSync, strFromU8 } from 'fflate';
import { decodeEntities } from '../text.js';
import { familyOf, charWidth } from '../metrics.js';
import { classifyChordLine } from '../clean.js';

function cellText(tc) {
  const paras = [...tc.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((p) =>
    [...p[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>/g)].map((t) => (t[1] !== undefined ? decodeEntities(t[1]) : ' ')).join(''),
  );
  return paras.join(' ').replace(/\u00a0/g, ' ');
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function chordGrid(tbl) {
  const rows = [...tbl.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((r) => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => cellText(c[0])));
  if (rows.length < 2) return null;
  const chordish = (c) => classifyChordLine(c, { latin: true }) || c.split(/\s+/).every((t) => /^[A-G][#b]?[a-z0-9#+°º/()]{0,6}$/.test(t));
  const isChordRow = (cells) => cells.some((c) => c.trim()) && cells.every((c) => !c.trim() || chordish(c.trim()));
  const out = [];
  let pairs = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const next = rows[i + 1];
    if (next && isChordRow(r) && !isChordRow(next) && next.some((c) => c.trim())) {
      let line = '';
      for (let k = 0; k < Math.max(r.length, next.length); k++) {
        const chord = (r[k] ?? '').trim();
        if (chord) line += chord.split(/\s+/).map((c) => `[${c}]`).join(' ');
        line += next[k] ?? '';
      }
      out.push(line);
      pairs += 1;
      i += 1;
    } else out.push(r.join(' ').trim());
  }
  if (pairs === 0 || pairs * 2 < rows.length * 0.5) return null;
  return out.map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('');
}

function attr(xml, name) {
  const m = new RegExp(`${name}="([^"]*)"`).exec(xml);
  return m ? m[1] : null;
}

function rPrOf(xml) {
  const m = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(xml);
  return m ? m[1] : '';
}

function fontFrom(rpr, theme) {
  const f = /<w:rFonts\b([^>]*)\/?>/.exec(rpr);
  if (!f) return null;
  const a = f[1];
  const direct = attr(a, 'w:ascii') ?? attr(a, 'w:hAnsi');
  if (direct) return direct;
  const th = attr(a, 'w:asciiTheme') ?? attr(a, 'w:hAnsiTheme');
  if (th) return th.startsWith('major') ? theme.major : theme.minor;
  return null;
}

function sizeFrom(rpr) {
  const s = /<w:sz w:val="(\d+)"/.exec(rpr);
  return s ? Number(s[1]) / 2 : null;
}

function readTheme(files) {
  const xml = files['word/theme/theme1.xml'] ? strFromU8(files['word/theme/theme1.xml']) : '';
  const minor = /<a:minorFont>[\s\S]*?<a:latin typeface="([^"]*)"/.exec(xml);
  const major = /<a:majorFont>[\s\S]*?<a:latin typeface="([^"]*)"/.exec(xml);
  return { minor: minor ? minor[1] : 'Calibri', major: major ? major[1] : 'Calibri Light' };
}

function readStyles(files, theme) {
  const xml = files['word/styles.xml'] ? strFromU8(files['word/styles.xml']) : '';
  const defBlock = /<w:rPrDefault>([\s\S]*?)<\/w:rPrDefault>/.exec(xml);
  const defaults = {
    font: (defBlock && fontFrom(defBlock[1], theme)) || theme.minor,
    size: (defBlock && sizeFrom(defBlock[1])) || 11,
  };
  const styles = new Map();
  let defaultParagraph = null;
  for (const m of xml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = attr(m[1], 'w:styleId');
    const body = m[2];
    const based = /<w:basedOn w:val="([^"]*)"/.exec(body);
    const rpr = rPrOf(body);
    styles.set(id, { basedOn: based ? based[1] : null, font: fontFrom(rpr, theme), size: sizeFrom(rpr) });
    if (attr(m[1], 'w:type') === 'paragraph' && attr(m[1], 'w:default') === '1') defaultParagraph = id;
  }
  return { defaults, styles, defaultParagraph };
}

function resolveStyle(st, id, seen = new Set()) {
  if (!id || seen.has(id) || !st.styles.has(id)) return { font: null, size: null };
  seen.add(id);
  const s = st.styles.get(id);
  const parent = resolveStyle(st, s.basedOn, seen);
  return { font: s.font ?? parent.font, size: s.size ?? parent.size };
}

function defaultTabStop(files) {
  const xml = files['word/settings.xml'] ? strFromU8(files['word/settings.xml']) : '';
  const m = /<w:defaultTabStop w:val="(\d+)"/.exec(xml);
  return m ? Number(m[1]) : 720;
}

export function readDocx(buf) {
  const files = unzipSync(new Uint8Array(buf));
  const docEntry = files['word/document.xml'];
  if (!docEntry) throw new Error('no es un .docx valido (falta word/document.xml)');
  let xml = strFromU8(docEntry);
  // Los cuadros de texto vienen dos veces (version nueva y "fallback"): se queda una.
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');

  // Tablas "acorde arriba / letra abajo" (asi exportan algunos sitios): cada par de filas se
  // arma como una linea ChordPro, para que la letra quede junta y el acorde sobre su silaba.
  xml = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (tbl) => chordGrid(tbl) ?? tbl);

  const theme = readTheme(files);
  const st = readStyles(files, theme);
  const tabStop = defaultTabStop(files);

  const lines = [];
  const fontsUsed = new Map();

  for (const pm of xml.matchAll(/<w:p\b[^>]*\/>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const p = pm[1] ?? '';
    const pPr = (/<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(p) || ['', ''])[1];
    const pStyleId = (/<w:pStyle w:val="([^"]*)"/.exec(pPr) || [])[1] ?? st.defaultParagraph;
    const pStyle = resolveStyle(st, pStyleId);
    const customTabs = [...pPr.matchAll(/<w:tab w:val="(?!clear)[^"]*" w:pos="(\d+)"/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
    const indent = Number((/<w:ind\b[^>]*w:(?:left|start)="(-?\d+)"/.exec(pPr) || [])[1] ?? 0);

    let text = '';
    let xs = [];
    let x = indent;

    const flush = () => {
      xs.push(x);
      lines.push({ text, xs });
      text = '';
      xs = [];
      x = indent;
    };

    // Recorre los tramos (runs) en orden, incluidos los que estan dentro de hipervinculos.
    const body = p.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, '');
    for (const rm of body.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)) {
      const run = rm[1];
      const rpr = rPrOf(run);
      const rStyle = resolveStyle(st, (/<w:rStyle w:val="([^"]*)"/.exec(rpr) || [])[1]);
      const font = fontFrom(rpr, theme) ?? rStyle.font ?? pStyle.font ?? st.defaults.font;
      const size = sizeFrom(rpr) ?? rStyle.size ?? pStyle.size ?? st.defaults.size;
      const family = familyOf(font);
      const em = size * 20; // twips por em

      const content = run.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '');
      for (const tm of content.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:t\s*\/>|<w:tab\/>|<w:br\b[^>]*\/>|<w:cr\/>|<w:noBreakHyphen\/>|<w:sym\b[^>]*\/>/g)) {
        const tag = tm[0];
        if (tag.startsWith('<w:tab')) {
          const next = customTabs.find((t) => t > x + 1) ?? (Math.floor(x / tabStop) + 1) * tabStop;
          xs.push(x);
          text += '\t';
          x = next;
        } else if (tag.startsWith('<w:br') || tag.startsWith('<w:cr')) {
          flush();
        } else if (tag.startsWith('<w:noBreakHyphen')) {
          xs.push(x);
          text += '-';
          x += (charWidth(family, '-') / 1000) * em;
        } else if (tm[1] !== undefined) {
          for (const ch of decodeEntities(tm[1])) {
            xs.push(x);
            text += ch;
            x += (charWidth(family, ch) / 1000) * em;
            if (ch.trim()) fontsUsed.set(family, (fontsUsed.get(family) ?? 0) + 1);
          }
        }
      }
    }
    flush();
  }

  const total = [...fontsUsed.values()].reduce((a, b) => a + b, 0) || 1;
  const proportional = 1 - (fontsUsed.get('mono') ?? 0) / total;
  return { lines, proportional };
}
