/* IIM Kozhikode Roadmap Studio - reads input packs (.zip, .xlsx, .csv, .docx, .pdf, .txt, .md, .json) */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});
  const { norm, truthy, num } = RS;

  const SHEET_MAP = [
    ['context', ['context', 'company', 'setup', 'company and product', 'company product context', 'basics']],
    ['goals', ['goals', 'business goals', 'objectives', 'metrics', 'goals and metrics', 'okrs']],
    ['personas', ['personas', 'customers', 'customer personas']],
    ['stakeholders', ['stakeholders', 'people', 'team', 'directory', 'roster']],
    ['evidence', ['evidence', 'inputs', 'research', 'insights', 'customer evidence', 'evidence log']],
    ['ideas', ['ideas', 'backlog', 'ideas backlog', 'features', 'candidate features', 'feature ideas']],
    ['journey', ['journey', 'user journey', 'journey map', 'customer journey']],
    ['bmc', ['bmc', 'business model', 'business model canvas', 'canvas']],
    ['drivers', ['drivers', 'external drivers', 'external']],
    ['financial', ['financial', 'finance', 'financials', 'financial context']],
    ['platform', ['platform', 'technology', 'tech', 'platform and technology']],
    ['risks', ['risks', 'project', 'dependencies', 'risks and dependencies', 'project risks']],
  ];
  const SKIP = ['readme', 'read me', 'instructions', 'how to use', 'guide', 'checklist'];

  const SYN = {
    ideas: { name: ['idea', 'feature', 'name', 'title', 'candidate feature', 'idea feature'], description: ['description', 'details', 'what it does'], theme: ['theme', 'theme hint'],
      source: ['source', 'where it came from', 'origin'], requestedBy: ['requested by', 'requester', 'requested'], effort: ['effort', 'estimate', 'effort sprint weeks', 'sprint weeks', 'effort weeks'],
      deps: ['depends on', 'dependencies', 'deps', 'dependency'], confidence: ['confidence', 'confidence %', 'confidence pct'], d: ['d', 'desirability'], f: ['f', 'feasibility'], v: ['v', 'viability'],
      infra: ['infrastructure', 'infra', 'enabler', 'platform enabler'], inBuild: ['in build', 'in development', 'inbuild'], notBefore: ['not before', 'earliest', 'earliest bucket'], personas: ['personas', 'target customers', 'persona'] },
    evidence: { id: ['id', 'ref'], summary: ['what it says', 'summary', 'finding', 'insight', 'evidence'], sourceType: ['source type', 'type'], source: ['source', 'from', 'who'], base: ['out of', 'base', 'n'], theme: ['theme', 'theme hint'] },
    goals: { goal: ['goal', 'objective', 'business goal'], code: ['code', 'id'] },
    personas: { name: ['persona', 'name'], kind: ['type', 'kind', 'type user buyer'], job: ['job to be done', 'job', 'jtbd'], frustration: ['core frustration', 'frustration', 'pain'] },
    stakeholders: { role: ['role on roadmap', 'role'], appRole: ['access', 'app role'] },
    journey: { aha: ['aha moment', 'aha'], pain: ['pain point', 'pain'] },
    drivers: { effect: ['effect on the roadmap', 'effect', 'impact'] },
    platform: { item: ['consideration', 'item'] },
    risks: { item: ['risk or dependency', 'risk', 'item', 'dependency'], related: ['related ideas', 'related', 'ideas'] },
  };

  function catFor(name) {
    const n = norm(String(name).replace(/\.(csv|xlsx|xls)$/i, '').replace(/^\d+[\s_.-]*/, ''));
    if (SKIP.some((s) => n === s || n.startsWith(s))) return 'skip';
    for (const [key, names] of SHEET_MAP) if (names.some((x) => n === x)) return key;
    for (const [key, names] of SHEET_MAP) if (names.some((x) => n.includes(x))) return key;
    return null;
  }

  function colFor(cat, header) {
    const h = norm(header);
    if (!h) return null;
    const c = RS.CATS.find((x) => x.key === cat);
    const syn = SYN[cat] || {};
    for (const col of c.cols) if ((syn[col.k] || []).some((s) => s === h)) return col;
    for (const col of c.cols) if (norm(col.k) === h || norm(col.label) === h) return col;
    return null;
  }

  function coerce(col, v) {
    if (v === undefined || v === null) return '';
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (col.type === 'bool') return truthy(v);
    if (col.type === 'num') { const n = num(v); return n === null ? '' : n; }
    if (col.type === 'sel') {
      const s = String(v).trim();
      const hit = col.opts.find((o) => o.toLowerCase() === s.toLowerCase());
      if (hit !== undefined) return hit;
      if (col.opts.includes('1')) { const n = num(s); return n && n >= 1 && n <= 3 ? String(Math.round(n)) : ''; }
      return s;
    }
    return String(v).trim();
  }

  function rowsToTable(cat, rows, report) {
    if (!rows.length) return [];
    const headers = Object.keys(rows[0]);
    const map = {};
    const unknown = [];
    headers.forEach((h) => { const col = colFor(cat, h); if (col) map[h] = col; else if (String(h).trim() && !/^__EMPTY/.test(h)) unknown.push(h); });
    if (unknown.length) report.warnings.push(`${cat}: ignored column(s) ${unknown.map((u) => '"' + u + '"').join(', ')}`);
    const out = [];
    for (const r of rows) {
      const o = {};
      let any = false;
      for (const [h, col] of Object.entries(map)) {
        const val = coerce(col, r[h]);
        if (val !== '' && val !== false) any = true;
        o[col.k] = val;
      }
      if (any) out.push(o);
    }
    return out;
  }

  function rowsToForm(cat, rows) {
    // two columns: Field | Value (header row may be anything)
    const c = RS.CATS.find((x) => x.key === cat);
    const o = {};
    for (const r of rows) {
      const vals = Object.values(r);
      if (vals.length < 2) continue;
      const label = norm(vals[0]);
      const value = vals.slice(1).find((x) => String(x ?? '').trim() !== '');
      if (!label || value === undefined) continue;
      let f = c.fields.find((ff) => norm(ff.label) === label || norm(ff.k) === label);
      if (!f) {
        const cands = c.fields.filter((ff) => norm(ff.label).startsWith(label) || label.startsWith(norm(ff.label)));
        cands.sort((x, y) => Math.abs(norm(x.label).length - label.length) - Math.abs(norm(y.label).length - label.length));
        f = cands[0];
      }
      if (f) o[f.k] = f.type === 'num' ? (num(value) ?? '') : (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim());
    }
    return o;
  }

  function keyOf(cat, r) {
    const k = { ideas: 'code', goals: 'code', evidence: 'id', personas: 'name', stakeholders: 'email', journey: 'step', drivers: 'driver', financial: 'item', platform: 'item', risks: 'item' }[cat];
    let v = r[k];
    if (cat === 'stakeholders' && !String(v || '').trim()) v = r.name;
    if (cat === 'evidence' && !String(v || '').trim()) v = r.summary;
    return norm(v);
  }

  function merge(ws, cat, data, report) {
    const c = RS.CATS.find((x) => x.key === cat);
    if (c.type === 'form') {
      let n = 0;
      for (const [k, v] of Object.entries(data)) if (String(v).trim() !== '') { ws.inputs[cat][k] = v; n++; }
      report.counts[cat] = (report.counts[cat] || 0) + n;
      return;
    }
    const list = ws.inputs[cat];
    let added = 0, updated = 0;
    for (const row of data) {
      const k = keyOf(cat, row);
      const hit = k ? list.find((x) => keyOf(cat, x) === k) : null;
      if (hit) { Object.assign(hit, row); updated++; }
      else { row._id = RS.uid('r'); list.push(row); added++; }
    }
    report.counts[cat] = (report.counts[cat] || 0) + added + updated;
    if (updated) report.warnings.push(`${c.label}: ${updated} existing row(s) updated`);
  }

  async function readDocText(name, buf) {
    const ext = name.split('.').pop().toLowerCase();
    if (ext === 'txt' || ext === 'md' || ext === 'markdown') return new TextDecoder().decode(buf);
    if (ext === 'docx') {
      if (!window.mammoth) throw new Error('Word reader not loaded');
      const r = await window.mammoth.extractRawText({ arrayBuffer: buf });
      return r.value;
    }
    if (ext === 'pdf') {
      const pdfjs = await import(new URL('vendor/pdf.min.mjs', document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', document.baseURI).href;
      const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
      let out = '';
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        out += tc.items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n\n';
      }
      return out;
    }
    return null;
  }

  async function handleFile(ws, name, buf, report) {
    const base = name.split('/').pop();
    if (!base || base.startsWith('.') || name.includes('__MACOSX')) return;
    if (/^readme/i.test(base) && /\.(txt|md)$/i.test(base)) return;
    const ext = base.split('.').pop().toLowerCase();
    if (ext === 'zip') {
      const zip = await window.JSZip.loadAsync(buf);
      const entries = Object.values(zip.files).filter((f) => !f.dir);
      // workbooks first, then CSVs, then documents
      const order = (f) => (/\.xlsx?$/i.test(f.name) ? 0 : /\.csv$/i.test(f.name) ? 1 : 2);
      entries.sort((a, b) => order(a) - order(b));
      for (const f of entries) await handleFile(ws, f.name, await f.async('arraybuffer'), report);
      return;
    }
    if (ext === 'json') {
      const data = JSON.parse(new TextDecoder().decode(buf));
      if (data && data.schema === 'iimk-rs-2') { report.workspace = data; return; }
      report.warnings.push(base + ': not an IIM Kozhikode Roadmap Studio file, skipped');
      return;
    }
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
      if (!window.XLSX) throw new Error('Spreadsheet reader not loaded');
      const wb = ext === 'csv' ? window.XLSX.read(new TextDecoder().decode(buf), { type: 'string', cellDates: true }) : window.XLSX.read(buf, { type: 'array', cellDates: true });
      for (const sn of wb.SheetNames) {
        const cat = catFor(ext === 'csv' ? base : sn);
        if (cat === 'skip') continue;
        if (!cat) { report.warnings.push(`${base}${ext === 'csv' ? '' : ' › ' + sn}: sheet name not recognised, skipped`); continue; }
        const c = RS.CATS.find((x) => x.key === cat);
        const sheet = wb.Sheets[sn];
        if (c.type === 'form') {
          const rows = window.XLSX.utils.sheet_to_json(sheet, { header: ['f', 'v', 'v2'], defval: '', raw: true });
          merge(ws, cat, rowsToForm(cat, rows), report);
        } else {
          const rows = window.XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
          merge(ws, cat, rowsToTable(cat, rows, report), report);
        }
      }
      report.files.push(base);
      return;
    }
    if (['txt', 'md', 'markdown', 'docx', 'pdf'].includes(ext)) {
      const text = await readDocText(base, buf);
      if (!text || !text.trim()) { report.warnings.push(base + ': no readable text found (a scanned PDF needs OCR first)'); return; }
      const existing = ws.inputs.docs.find((d) => d.name === base);
      const doc = { id: existing ? existing.id : RS.uid('d'), name: base, type: ext, text: text.slice(0, 400000), chars: text.length, addedAt: new Date().toISOString() };
      if (text.length > 400000) report.warnings.push(base + ': very long; only the first 400,000 characters were kept');
      if (existing) Object.assign(existing, doc); else ws.inputs.docs.push(doc);
      report.docs.push(base);
      return;
    }
    report.warnings.push(base + ': file type .' + ext + ' is not supported, skipped');
  }

  async function importFiles(ws, files) {
    const report = { counts: {}, docs: [], files: [], warnings: [], workspace: null };
    for (const f of files) {
      try { await handleFile(ws, f.name, await f.arrayBuffer(), report); }
      catch (e) { report.warnings.push(f.name + ': could not be read (' + (e.message || e) + ')'); }
    }
    RS.normalize(ws);
    return report;
  }

  async function importUrl(ws, url, name) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('Could not download ' + name + ' (' + r.status + ')');
    const buf = await r.arrayBuffer();
    const report = { counts: {}, docs: [], files: [], warnings: [], workspace: null };
    await handleFile(ws, name, buf, report);
    RS.normalize(ws);
    return report;
  }

  function reportText(rep) {
    const parts = [];
    for (const [k, n] of Object.entries(rep.counts)) { const c = RS.CATS.find((x) => x.key === k); parts.push(`${c ? c.label : k}: ${n}`); }
    if (rep.docs.length) parts.push(`Documents: ${rep.docs.length}`);
    return parts.join(' · ') || 'Nothing recognised';
  }

  Object.assign(RS, { importFiles, importUrl, reportText, catFor });
})();
