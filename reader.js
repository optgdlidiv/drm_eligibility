/* Reads the officer list (.xlsx or .csv) inside the browser. Nothing is uploaded. */
(function (root) {
  'use strict';
  const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z]/g, '');
  // Header text (letters only) -> field
  const HEADERS = { sno: 'sno', name: 'name', desig: 'desig', grade: 'grade', dob: 'dob',
    batch: 'batch', allottmentyear: 'allotment', allotmentyear: 'allotment', service: 'service', remarks: 'remarks', rly: 'rly' };
  const REQUIRED = { sno: 'S.No.', name: 'NAME', dob: 'DOB', batch: 'BATCH', service: 'Service' };

  async function unzip(buffer) {
    const v = new DataView(buffer), bytes = new Uint8Array(buffer);
    let e = buffer.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('This file is not a valid .xlsx workbook.');
    const files = {};
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n > 0; n--) {
      const nameLen = v.getUint16(p + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      files[name] = { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) };
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return async name => {
      const f = files[name];
      if (!f) return null;
      const start = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
      const raw = bytes.subarray(start, start + f.size);
      if (f.method === 0) return new TextDecoder().decode(raw);
      const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(s).text();
    };
  }

  const xml = t => new DOMParser().parseFromString(t, 'application/xml');
  const tags = (n, t) => Array.from(n.getElementsByTagNameNS('*', t));
  const textOf = n => tags(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');

  function colIndex(ref) {
    let n = 0;
    for (const ch of ref) { if (ch < 'A') break; n = n * 26 + ch.charCodeAt(0) - 64; }
    return n - 1;
  }

  function sheetRows(doc, strings) {
    return tags(doc, 'row').map(row => {
      const out = [];
      tags(row, 'c').forEach((c, i) => {
        const ref = c.getAttribute('r'), type = c.getAttribute('t');
        const vn = tags(c, 'v')[0], raw = vn ? vn.textContent : null;
        let val = null;
        if (type === 'inlineStr') val = textOf(c);
        else if (raw === null || type === 'e') val = null;
        else if (type === 's') val = strings[+raw];
        else if (type === 'str' || type === 'd') val = raw;
        else val = Number(raw);
        out[ref ? colIndex(ref) : i] = val;
      });
      return out;
    });
  }

  async function readXlsx(buffer) {
    const get = await unzip(buffer);
    const wbText = await get('xl/workbook.xml');
    if (!wbText) throw new Error('This file is not a valid .xlsx workbook.');
    const wb = xml(wbText);
    const date1904 = tags(wb, 'workbookPr').some(n => /^(1|true)$/.test(n.getAttribute('date1904') || ''));
    const rels = {};
    tags(xml(await get('xl/_rels/workbook.xml.rels')), 'Relationship').forEach(r => { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const ss = await get('xl/sharedStrings.xml');
    const strings = ss ? tags(xml(ss), 'si').map(textOf) : [];
    const sheets = tags(wb, 'sheet').map(s => ({
      name: s.getAttribute('name'),
      target: rels[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')],
    }));
    sheets.sort((a, b) => (b.name === 'Input_Sheet') - (a.name === 'Input_Sheet'));
    let firstError;
    for (const s of sheets) {
      if (!s.target) continue;
      const path = s.target[0] === '/' ? s.target.slice(1) : 'xl/' + s.target;
      const text = await get(path);
      if (!text) continue;
      try { return Object.assign(toOfficers(sheetRows(xml(text), strings), date1904), { sheet: s.name }); }
      catch (err) { firstError = firstError || err; }
    }
    throw firstError || new Error('No sheet found in this workbook.');
  }

  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    text = text.replace(/^\ufeff/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function validDate(y, m, d) {
    const t = utc(y, m, d);
    return t.getUTCFullYear() === y && t.getUTCMonth() === m && t.getUTCDate() === d ? t : null;
  }
  // Text dates are day first, as in the sheet, unless monthFirst.
  function parseDate(v, date1904, monthFirst) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + (Math.floor(v) + (date1904 ? 1462 : 0)) * 864e5);
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return validDate(+m[1], m[2] - 1, +m[3]);
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (m) return monthFirst ? validDate(+m[3], m[1] - 1, +m[2]) : validDate(+m[3], m[2] - 1, +m[1]);
    m = s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3})[A-Za-z]*[\s\-\/,]+(\d{4})$/);
    if (m && MONTHS.includes(m[2].toLowerCase())) return validDate(+m[3], MONTHS.indexOf(m[2].toLowerCase()), +m[1]);
    return null;
  }

  function toOfficers(rows, date1904) {
    const h = rows.findIndex(r => {
      const n = Array.from(r, norm);
      return n.includes('name') && n.includes('dob');
    });
    if (h < 0) throw new Error('Could not find the header row with NAME and DOB.');
    const col = {};
    Array.from(rows[h], norm).forEach((k, i) => { if (HEADERS[k] && !(HEADERS[k] in col)) col[HEADERS[k]] = i; });
    const missing = Object.keys(REQUIRED).filter(k => !(k in col)).map(k => REQUIRED[k]);
    if (missing.length) throw new Error('Missing column: ' + missing.join(', '));
    const str = (r, k) => (k in col && r[col[k]] != null ? String(r[col[k]]).replace(/\s+/g, ' ').trim() : '');
    const num = (r, k) => { const s = str(r, k); return s !== '' && isFinite(s) ? Number(s) : null; };
    const body = rows.slice(h + 1).filter(r => str(r, 'name') && str(r, 'service'));
    const monthFirst = body.some(r => {
      const m = String(r[col.dob]).trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-]\d{4}$/);
      return m && +m[2] > 12;
    });
    const seen = new Set(), warnings = [];
    const officers = body.map(r => {
      const o = { sno: num(r, 'sno'), name: str(r, 'name'), desig: str(r, 'desig'), grade: str(r, 'grade'),
        remarks: str(r, 'remarks'), service: str(r, 'service').toUpperCase(),
        dob: parseDate(r[col.dob], date1904, monthFirst),
        // Recent rows leave BATCH blank and give the year of allotment instead.
        batch: num(r, 'batch') === null ? num(r, 'allotment') : num(r, 'batch') };
      if (o.sno === null || seen.has(o.sno)) throw new Error('S.No. must be present and unique. Check the row for ' + o.name + '.');
      seen.add(o.sno);
      return o;
    });
    if (!officers.length) throw new Error('No officers found under the header row.');
    const bad = officers.filter(o => !o.dob).length;
    if (bad) warnings.push(bad + ' officer(s) have no readable date of birth and are never selected.');
    return { officers, warnings };
  }

  async function readFile(file) {
    const buffer = await file.arrayBuffer();
    const b = new Uint8Array(buffer);
    if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(buffer);
    if (/\.xls$/i.test(file.name)) throw new Error('Old .xls files are not supported. Save it as .xlsx or .csv.');
    return toOfficers(parseCsv(new TextDecoder().decode(buffer)), false);
  }

  const api = { readFile, parseCsv, parseDate, toOfficers };
  if (typeof module !== 'undefined') module.exports = api; else root.Reader = api;
})(this);
