(function () {
  'use strict';
  const { TIERS, REGIONS, PROJECTS, estimate, sum, quantityFromDims } = Costs;
  const STORE_KEY = 'home-estimator:v1';
  const $ = (id) => document.getElementById(id);

  // ---- tiny DOM helper (text is always set via textContent, never innerHTML) ----
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  const qtyText = (n) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
  const projectOf = (id) => PROJECTS.find((p) => p.id === id);
  const tierLabel = (id) => TIERS.find((t) => t.id === id).label;

  // ---- saved state ----
  const state = { region: 'avg', contingency: 10, items: [] };
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!s) return;
      if (REGIONS.some((r) => r.id === s.region)) state.region = s.region;
      if (Number.isFinite(s.contingency)) state.contingency = Math.min(100, Math.max(0, s.contingency));
      if (Array.isArray(s.items)) {
        state.items = s.items.filter((i) => projectOf(i.projectId) && TIERS.some((t) => t.id === i.tier) && Number(i.quantity) > 0)
          .map((i) => ({ id: String(i.id), projectId: i.projectId, tier: i.tier, quantity: Number(i.quantity), name: String(i.name || '') }));
      }
    } catch (e) { /* storage unavailable or corrupt: start fresh */ }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  const est = (item) => estimate({ projectId: item.projectId, tier: item.tier, quantity: item.quantity, regionId: state.region, contingency: state.contingency / 100 });

  // ---- new-estimate form ----
  const form = { projectId: PROJECTS[0].id, tier: 'standard', direct: false, length: '', width: '', height: '', quantity: '' };

  function formQuantity() {
    const p = projectOf(form.projectId);
    if (p.mode === 'area' || p.mode === 'walls') {
      return form.direct ? parseFloat(form.quantity) : quantityFromDims(p.mode, form);
    }
    return parseFloat(form.quantity);
  }

  function numberInput(label, key, step) {
    return h('label', {}, label,
      h('input', { type: 'number', min: '0', step: step || 'any', inputmode: 'decimal', value: form[key],
        oninput: (e) => { form[key] = e.target.value; renderPreview(); } }));
  }

  function renderDims() {
    const p = projectOf(form.projectId);
    const box = $('dims');
    box.replaceChildren();
    const qtyLabel = 'How many ' + (p.mode === 'count' ? p.unit + 's' : p.unit + '?');
    if (p.mode === 'area' || p.mode === 'walls') {
      const direct = h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: form.direct, onchange: (e) => { form.direct = e.target.checked; renderDims(); renderPreview(); } }),
        'I already know the total');
      box.append(direct);
      if (form.direct) {
        box.append(numberInput('Total ' + p.unit, 'quantity'));
      } else {
        const fields = [numberInput(p.mode === 'walls' ? 'Room length (ft)' : 'Length (ft)', 'length'),
          numberInput(p.mode === 'walls' ? 'Room width (ft)' : 'Width (ft)', 'width')];
        if (p.mode === 'walls') fields.push(numberInput('Ceiling height (ft)', 'height'));
        box.append(h('div', { class: 'dims' }, fields), h('p', { class: 'qty-line', id: 'qty-line' }));
      }
    } else {
      box.append(numberInput(p.mode === 'count' ? 'How many ' + p.unit + 's?' : 'Total ' + p.unit, 'quantity'));
    }
  }

  function renderPreview() {
    const p = projectOf(form.projectId);
    const q = formQuantity();
    const line = $('qty-line');
    if (line) line.textContent = q ? 'That is ' + qtyText(q) + ' ' + p.unit : 'Enter positive numbers for every field.';
    const e = q ? estimate({ projectId: p.id, tier: form.tier, quantity: q, regionId: state.region, contingency: state.contingency / 100 }) : null;
    $('add').disabled = !e;
    $('preview').replaceChildren(e ? breakdown(e) : h('p', { class: 'empty' }, 'Fill in the size to see an estimate.'));
  }

  function breakdown(e) {
    const pct = (v) => (e.total ? (v / e.total) * 100 : 0).toFixed(2) + '%';
    const key = (cls, label, v) => h('span', {}, h('i', { class: 'dot ' + cls }), label + ' ', h('b', {}, money(v)));
    return h('div', {},
      h('div', { class: 'big' }, money(e.total)),
      h('div', { class: 'range' }, 'Likely range ' + money(e.low) + ' – ' + money(e.high)),
      h('div', { class: 'bar', role: 'img', 'aria-label': 'Materials, labor and contingency share of the total' },
        h('i', { class: 'mat', style: 'width:' + pct(e.materials) }),
        h('i', { class: 'lab', style: 'width:' + pct(e.labor) }),
        h('i', { class: 'con', style: 'width:' + pct(e.contingency) })),
      h('div', { class: 'legend' }, key('mat', 'Materials', e.materials), key('lab', 'Labor', e.labor), key('con', 'Contingency', e.contingency)));
  }

  function pushItem(item) {
    state.items.push({ id: String(Date.now()) + Math.random().toString(36).slice(2, 6), ...item });
  }
  function addItem() {
    const q = formQuantity();
    if (!(q > 0)) return;
    pushItem({ projectId: form.projectId, tier: form.tier, quantity: q, name: $('name').value.trim() });
    $('name').value = '';
    save();
    renderBudget();
  }

  // ---- AI-assisted suggestions (the server calls Claude; the key never reaches the browser) ----
  async function initAi() {
    let status;
    try {
      const r = await fetch('api/status');
      if (!r.ok) return;
      status = await r.json();
    } catch (e) { return; } // opened as a plain file, or no server: leave the AI panel hidden
    $('ai').hidden = false;
    if (!status.ai) { $('ai-off').hidden = false; $('ai-form').hidden = true; return; }
    $('ai-go').addEventListener('click', runAi);
  }

  function setAiStatus(msg, isError) {
    const s = $('ai-status');
    s.textContent = msg; s.classList.toggle('error', !!isError);
  }

  async function runAi() {
    const description = $('ai-text').value.trim();
    if (!description) { setAiStatus('Describe the project first.', true); return; }
    $('ai-go').disabled = true; $('ai-result').replaceChildren();
    setAiStatus('Thinking… this can take up to a minute.');
    try {
      const r = await fetch('api/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ description, tier: form.tier }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Request failed (' + r.status + ')');
      setAiStatus('');
      renderSuggestions(data);
    } catch (e) {
      setAiStatus(e.message || 'Something went wrong.', true);
    } finally {
      $('ai-go').disabled = false;
    }
  }

  function noteList(title, lines) {
    return lines.length ? [h('p', { class: 'notes-title' }, title), h('ul', { class: 'notes' }, lines.map((l) => h('li', {}, l)))] : [];
  }

  function renderSuggestions(data) {
    const priced = data.items.map((s) => ({ s, p: projectOf(s.projectId), e: est(s) })).filter((x) => x.p && x.e);
    const out = $('ai-result');
    const kids = [];
    if (data.summary) kids.push(h('p', {}, data.summary));
    if (priced.length) {
      const sum1 = sum(priced.map((x) => x.e));
      const buttons = [];
      const addOne = (x, btn) => {
        if (x.added) return;
        x.added = true;
        pushItem({ projectId: x.s.projectId, tier: x.s.tier, quantity: x.s.quantity, name: x.s.label });
        btn.textContent = 'Added'; btn.disabled = true;
      };
      const rows = priced.map((x) => {
        const { s, p, e } = x;
        const btn = h('button', { type: 'button', class: 'icon' }, 'Add');
        btn.addEventListener('click', () => { addOne(x, btn); save(); renderBudget(); });
        buttons.push(btn);
        return h('li', {},
          h('div', { class: 'what' }, p.icon + ' ' + (s.label ? s.label + ' · ' : '') + p.name),
          h('div', { class: 'cost' }, money(e.total)),
          h('div', { class: 'detail' }, tierLabel(s.tier) + ' · ' + qtyText(s.quantity) + ' ' + p.unit + (s.reasoning ? ' — ' + s.reasoning : '')),
          btn);
      });
      const all = h('button', { type: 'button', class: 'primary' }, 'Add all (' + money(sum1.total) + ')');
      all.addEventListener('click', () => {
        priced.forEach((x, i) => addOne(x, buttons[i])); // skips ones already added
        save(); renderBudget(); all.disabled = true; all.textContent = 'All added';
      });
      kids.push(h('ul', { class: 'sugg' }, rows), all);
    } else {
      kids.push(h('p', { class: 'hint' }, 'No priceable work found in that description.'));
    }
    kids.push(...noteList('Assumptions', data.assumptions), ...noteList('Not covered by the price tables', data.unsupported), ...noteList('Questions to refine this', data.questions));
    out.replaceChildren(...kids);
  }

  // ---- budget list ----
  function renderBudget() {
    const box = $('budget');
    $('budget-meta').textContent = state.items.length
      ? REGIONS.find((r) => r.id === state.region).label + ' · ' + state.contingency + '% contingency'
      : '';
    ['csv', 'print', 'clear'].forEach((id) => { $(id).disabled = !state.items.length; });
    if (!state.items.length) {
      box.replaceChildren(h('p', { class: 'empty-budget' }, 'Nothing here yet. Add estimates above to build a whole-home budget.'));
      return;
    }
    const rows = state.items.map((item) => ({ item, e: est(item), p: projectOf(item.projectId) }));
    const t = sum(rows.map((r) => r.e));
    const list = h('ul', { class: 'items' }, rows.map(({ item, e, p }) =>
      h('li', {},
        h('div', { class: 'what' }, p.icon + ' ' + (item.name ? item.name + ' · ' : '') + p.name),
        h('div', { class: 'cost' }, money(e.total), h('small', {}, money(e.low) + ' – ' + money(e.high))),
        h('button', { class: 'icon rm', type: 'button', 'aria-label': 'Remove ' + p.name, onclick: () => { state.items = state.items.filter((i) => i.id !== item.id); save(); renderBudget(); } }, '✕'),
        h('div', { class: 'detail' }, tierLabel(item.tier) + ' · ' + qtyText(item.quantity) + ' ' + p.unit + ' · materials ' + money(e.materials) + ', labor ' + money(e.labor)))));
    const totalBox = h('div', { class: 'total' }, breakdown(t));
    box.replaceChildren(list, totalBox);
  }

  // ---- export ----
  const csvCell = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  function exportCsv() {
    const rows = [['Label', 'Project', 'Quality', 'Quantity', 'Unit', 'Materials', 'Labor', 'Contingency', 'Total', 'Low', 'High']];
    const ests = [];
    for (const item of state.items) {
      const e = est(item), p = projectOf(item.projectId);
      ests.push(e);
      rows.push([item.name, p.name, tierLabel(item.tier), item.quantity, p.unit, e.materials, e.labor, e.contingency, e.total, e.low, e.high]);
    }
    const t = sum(ests);
    rows.push(['TOTAL', '', '', '', '', t.materials, t.labor, t.contingency, t.total, t.low, t.high]);
    rows.push([]);
    rows.push(['Region: ' + REGIONS.find((r) => r.id === state.region).label + '; contingency ' + state.contingency + '%. Ballpark estimate, not a quote.']);
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'home-improvement-budget.csv' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- wire up ----
  function init() {
    load();
    $('region').append(...REGIONS.map((r) => h('option', { value: r.id }, r.label)));
    $('region').value = state.region;
    $('region').addEventListener('change', (e) => { state.region = e.target.value; save(); renderPreview(); renderBudget(); });

    $('contingency').value = state.contingency;
    $('contingency').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      state.contingency = Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0;
      save(); renderPreview(); renderBudget();
    });

    $('project').append(...PROJECTS.map((p) => h('option', { value: p.id }, p.icon + ' ' + p.name)));
    $('project').addEventListener('change', (e) => {
      form.projectId = e.target.value; form.direct = false; form.length = form.width = form.height = form.quantity = '';
      $('note').textContent = projectOf(form.projectId).note;
      renderDims(); renderPreview();
    });
    $('note').textContent = projectOf(form.projectId).note;

    $('tiers').append(...TIERS.map((t) => h('label', {},
      h('input', { type: 'radio', name: 'tier', value: t.id, checked: t.id === form.tier,
        onchange: () => { form.tier = t.id; renderPreview(); } }),
      h('span', {}, t.label))));

    $('add').addEventListener('click', addItem);
    $('csv').addEventListener('click', exportCsv);
    $('print').addEventListener('click', () => window.print());
    $('clear').addEventListener('click', () => { if (confirm('Remove every estimate from your budget?')) { state.items = []; save(); renderBudget(); } });

    renderDims(); renderPreview(); renderBudget();
    initAi();
  }
  init();
})();
