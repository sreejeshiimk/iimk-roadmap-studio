/* IIM Kozhikode Roadmap Studio - helpers */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const truthy = (v) => /^(y|yes|true|1|x|✓|mandate|infra|infrastructure|in build)$/i.test(String(v ?? '').trim());
  const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; };
  const today = () => new Date().toISOString().slice(0, 10);
  const fmtDate = (iso) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return String(iso); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
  const fmtTime = (iso) => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return String(iso); return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };

  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  function toast(msg, kind) {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.setAttribute('role', 'status');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, kind === 'err' ? 7000 : 3800);
  }

  // modal(title, html, buttons[{label, kind, value}]) -> Promise<{value, form}>
  function modal(title, html, buttons, opts) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-wrap';
      wrap.innerHTML = `<div class="modal ${opts && opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-h"><h3>${esc(title)}</h3><button class="x" data-v="__close" aria-label="Close">×</button></div>
        <form class="modal-b" onsubmit="return false">${html}</form>
        <div class="modal-f">${(buttons || [{ label: 'OK', kind: 'primary', value: 'ok' }]).map((b) => `<button class="btn ${b.kind || ''}" data-v="${esc(b.value)}">${esc(b.label)}</button>`).join('')}</div></div>`;
      document.body.appendChild(wrap);
      const form = $('form', wrap);
      const close = (value) => {
        const data = {};
        $$('[name]', form).forEach((el) => { data[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
        wrap.remove();
        resolve({ value, form: data });
      };
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) {
          const v = b.dataset.v;
          if (v !== '__close' && v !== 'cancel' && b.dataset.v !== '' ) {
            const bad = $$('[required]', form).find((el) => !String(el.value).trim());
            if (bad) { bad.focus(); bad.classList.add('bad'); return; }
          }
          close(v === '__close' ? 'cancel' : v);
        } else if (e.target === wrap) close('cancel');
      });
      wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close('cancel'); });
      const first = $('input,textarea,select', form) || $('.modal-f .btn.primary', wrap);
      if (first) setTimeout(() => first.focus(), 30);
    });
  }

  function download(name, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: type || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function toCSV(rows, cols) {
    const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [cols.map((c) => q(c.label)).join(','), ...rows.map((r) => cols.map((c) => q(typeof c.get === 'function' ? c.get(r) : r[c.k])).join(','))].join('\n');
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard', 'ok'); }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Copied to clipboard', 'ok'); } catch { toast('Could not copy. Select the text and copy it yourself.', 'err'); }
      ta.remove();
    }
  }

  const slug = (s) => String(s || 'roadmap').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'roadmap';
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  Object.assign(RS, { esc, $, $$, truthy, num, today, fmtDate, fmtTime, debounce, toast, modal, download, toCSV, copyText, slug, norm });
})();
