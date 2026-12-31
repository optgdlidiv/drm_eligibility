(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const MONTH_NAME = { Jul: 'July', Dec: 'December' };
  const state = { officers: [], services: [], chosen: new Set(), settings: {}, cycles: [], output: [] };

  function el(tag, props, ...kids) {
    const n = Object.assign(document.createElement(tag), props || {});
    n.append(...kids);
    return n;
  }
  const two = n => String(n).padStart(2, '0');
  const fmt = d => (d ? two(d.getUTCDate()) + '/' + two(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() : '');
  const ageText = a => a.years + 'y ' + a.months + 'm';
  const title = c => MONTH_NAME[c.month] + ' ' + c.year;

  for (let y = 2026; y <= 2045; y++) $('year').append(el('option', { value: y, textContent: y }));
  function setForm(c) {
    $('month').value = c.month; $('year').value = c.year; $('count').value = Rules.CYCLE_DEFAULTS[c.month];
  }
  setForm({ month: 'Jul', year: 2027 });

  $('file').addEventListener('change', async () => {
    const f = $('file').files[0];
    if (!f) return;
    $('app').hidden = true;
    $('status').className = '';
    $('status').textContent = 'Reading ' + f.name + '…';
    try {
      const r = await Reader.readFile(f);
      state.officers = r.officers;
      state.services = [...new Set(r.officers.map(o => o.service))].sort();
      state.settings = {};
      state.services.forEach(s => { state.settings[s] = Rules.defaultSettings(r.officers, s); });
      state.chosen = new Set(state.services.includes('IRTS') ? ['IRTS'] : state.services.slice(0, 1));
      $('status').textContent = [r.officers.length + ' officers in ' + state.services.length + ' services loaded from ' + f.name + '.', ...r.warnings].join(' ');
      buildServices();
      $('app').hidden = false;
      refresh(true);
    } catch (e) {
      $('status').className = 'error';
      $('status').textContent = 'Could not read this file. ' + e.message;
    }
  });

  function buildServices() {
    $('svcList').replaceChildren(...state.services.map(s => {
      const box = el('input', { type: 'checkbox', value: s, checked: state.chosen.has(s) });
      box.addEventListener('change', () => { box.checked ? state.chosen.add(s) : state.chosen.delete(s); refresh(true); });
      return el('label', {}, box, s);
    }));
  }
  function setAll(on) {
    state.chosen = new Set(on ? state.services : []);
    $('svcList').querySelectorAll('input').forEach(b => { b.checked = on; });
    refresh(true);
  }
  $('svcAll').addEventListener('click', () => setAll(true));
  $('svcNone').addEventListener('click', () => setAll(false));
  document.addEventListener('click', e => { if (!$('svcDrop').contains(e.target)) $('svcDrop').open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('svcDrop').open = false; });

  $('month').addEventListener('change', () => { $('count').value = Rules.CYCLE_DEFAULTS[$('month').value]; });
  $('add').addEventListener('click', () => {
    const count = Number($('count').value);
    const fail = !state.chosen.size ? 'Select at least one service.'
      : !Number.isInteger(count) || count < 1 ? 'Enter the number of officers as a whole number, 1 or more.' : '';
    $('formError').textContent = fail;
    if (fail) return;
    const c = { month: $('month').value, year: Number($('year').value), count };
    state.cycles = state.cycles.filter(x => x.year !== c.year).concat(c);
    const next = Rules.nextCycle(c);
    if (next.year <= 2045) setForm(next);
    refresh();
  });
  $('pattern').addEventListener('click', () => {
    state.cycles = Rules.PATTERN.map(([month, year]) => ({ month, year, count: Rules.CYCLE_DEFAULTS[month] }));
    refresh();
  });
  $('clear').addEventListener('click', () => { state.cycles = []; setForm({ month: 'Jul', year: 2027 }); refresh(); });
  $('noRepeat').addEventListener('change', () => refresh());

  const chosen = () => state.services.filter(s => state.chosen.has(s));

  function buildStarts() {
    $('starts').replaceChildren(...chosen().map(s => {
      const set = state.settings[s], list = Rules.serviceList(state.officers, s);
      const start = el('input', { type: 'number', value: set.start === null ? '' : set.start });
      const excl = el('input', { type: 'text', value: set.exclude.join(', ') });
      const who = el('span', { className: 'who' });
      const describe = () => {
        const o = list.find(x => x.sno === set.start);
        who.textContent = o ? 'Starts at ' + o.name + ', batch ' + (o.batch === null ? 'not given' : o.batch) : 'No ' + s + ' officer has this S.No.';
        who.classList.toggle('error', !o);
      };
      start.addEventListener('input', () => { set.start = start.value === '' ? null : Number(start.value); describe(); refresh(); });
      excl.addEventListener('input', () => { set.exclude = (excl.value.match(/\d+/g) || []).map(Number); refresh(); });
      describe();
      return el('div', { className: 'start' }, el('strong', { textContent: s }),
        el('label', { className: 'field' }, el('span', { className: 'label', textContent: 'Start at S.No.' }), start),
        el('label', { className: 'field' }, el('span', { className: 'label', textContent: 'Leave out S.No.' }), excl), who);
    }));
  }

  function table(rows) {
    const head = ['#', 'S.No.', 'Name', 'Batch', 'Date of birth', 'Age', 'Designation', 'Remarks'];
    return el('div', { className: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...head.map(h => el('th', { textContent: h, scope: 'col' })))),
      el('tbody', {}, ...rows.map(({ officer: o, age }, i) => el('tr', {},
        ...[i + 1, o.sno, o.name, o.batch === null ? '' : o.batch, fmt(o.dob), ageText(age), o.desig, o.remarks]
          .map((v, k) => el('td', { textContent: v, className: [0, 1, 3, 4, 5].includes(k) ? 'n' : '' })))))));
  }

  function refresh(servicesChanged) {
    const services = chosen();
    $('svcText').textContent = !services.length ? 'Select service' : services.length === state.services.length ? 'All services'
      : services.length > 3 ? services.length + ' services' : services.join(', ');
    if (servicesChanged) buildStarts();
    state.output = services.length ? Rules.simulate(state.officers, services, state.cycles, state.settings,
      { noRepeat: $('noRepeat').checked }) : [];
    $('chips').replaceChildren(...state.cycles.slice().sort((a, b) => a.year - b.year).map(c => {
      const b = el('button', { type: 'button', className: 'chip', textContent: title(c) + ' · ' + c.count + '  ✕' });
      b.setAttribute('aria-label', 'Remove ' + title(c));
      b.addEventListener('click', () => { state.cycles = state.cycles.filter(x => x !== c); refresh(); });
      return b;
    }));
    const gap = state.cycles.length && $('noRepeat').checked ? Rules.missingYears(state.cycles) : [];
    $('gap').textContent = gap.length ? 'No cycle added for ' + gap.join(', ') + '. Officers who would be selected then can appear in later cycles.' : '';
    $('clear').hidden = !state.cycles.length;
    $('toolbar').hidden = !state.output.length;
    $('results').replaceChildren(...state.output.map(({ cycle, on, results }) => el('section', { className: 'card' },
      el('h2', { textContent: title(cycle) }),
      el('p', { className: 'hint', textContent: 'Under ' + Rules.AGE_LIMIT + ' on ' + fmt(on) }),
      ...results.flatMap(r => {
        const parts = [el('h3', { textContent: r.service + ': ' + r.selected.length + ' of ' + cycle.count + ' selected' })];
        if (r.selected.length < cycle.count) parts.push(el('p', { className: 'short', textContent: 'Only ' + r.selected.length + ' eligible officers remain in this list.' }));
        if (r.selected.length) parts.push(table(r.selected));
        if (r.overAge.length) parts.push(el('details', { className: 'over' },
          el('summary', { textContent: r.overAge.length + ' passed over because of age' }), table(r.overAge)));
        if (r.noDob.length) parts.push(el('p', { className: 'short', textContent: 'No date of birth: ' + r.noDob.map(o => o.name).join(', ') }));
        return parts;
      }))));
  }

  $('print').addEventListener('click', () => window.print());
  $('csv').addEventListener('click', () => {
    const q = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = [['Cycle', 'Service', 'Position', 'S.No.', 'Name', 'Batch', 'Date of birth', 'Age', 'Age as on', 'Designation', 'Remarks']];
    state.output.forEach(({ cycle, on, results }) => results.forEach(r => r.selected.forEach(({ officer: o, age }, i) =>
      rows.push([title(cycle), r.service, i + 1, o.sno, o.name, o.batch, fmt(o.dob), ageText(age), fmt(on), o.desig, o.remarks]))));
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
    el('a', { href: url, download: 'drm-eligibility.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();
