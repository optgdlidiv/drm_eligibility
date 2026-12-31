/* Selection rules. No officer data belongs in this repository. */
(function (root) {
  'use strict';

  // Per-service starting points, by S.No. in the officer list.
  // Services not listed start at their first officer of START_BATCH.
  const SERVICE_DEFAULTS = {
    IRTS: { start: 164, exclude: [162, 163] },
  };
  const START_BATCH = 2000;
  const AGE_LIMIT = 52;
  const CYCLE_DEFAULTS = { Jul: 5, Dec: 9 };
  const PATTERN = [['Jul', 2027], ['Dec', 2028], ['Jul', 2029], ['Dec', 2030]];

  // Dates are handled as UTC midnights so the viewer's time zone never matters.
  const utc = (y, m, d) => new Date(Date.UTC(y, m, d));

  // Age is counted on 1 January of the cycle year, for July and December alike.
  const ageDate = cycle => utc(cycle.year, 0, 1);

  function ageOn(dob, on) {
    let years = on.getUTCFullYear() - dob.getUTCFullYear();
    let months = on.getUTCMonth() - dob.getUTCMonth();
    if (on.getUTCDate() < dob.getUTCDate()) months--;
    if (months < 0) { years--; months += 12; }
    return { years, months };
  }

  // Officers of one service, in list (seniority) order.
  function serviceList(officers, service) {
    return officers.filter(o => o.service === service);
  }

  function defaultSettings(officers, service) {
    const list = serviceList(officers, service);
    const d = SERVICE_DEFAULTS[service];
    if (d) {
      const o = list.find(x => x.sno === d.start);
      if (o && o.batch === START_BATCH) return { start: d.start, exclude: d.exclude.slice() };
    }
    const first = list.find(o => o.batch !== null && o.batch >= START_BATCH);
    return { start: first ? first.sno : null, exclude: [] };
  }

  // Years from the first cycle up to the last one added that have no cycle yet.
  function missingYears(cycles) {
    const have = new Set(cycles.map(c => c.year)), out = [];
    for (let y = PATTERN[0][1]; y < Math.max(...have); y++) if (!have.has(y)) out.push(y);
    return out;
  }

  /* cycles: [{month:'Jul'|'Dec', year, count}], one per year
     settings: {service: {start, exclude:[sno]}}
     Returns cycles in date order, each with one result per service. */
  function simulate(officers, services, cycles, settings, opts) {
    const carry = !opts || opts.noRepeat !== false;
    const pools = services.map(service => {
      const list = serviceList(officers, service);
      const s = settings[service];
      const from = list.findIndex(o => o.sno === s.start);
      const excluded = new Set(s.exclude);
      const pool = from < 0 ? [] : list.slice(from).filter(o => !excluded.has(o.sno));
      return { service, pool, taken: new Set() };
    });
    return cycles.slice().sort((a, b) => a.year - b.year).map(cycle => {
      const on = ageDate(cycle);
      const results = pools.map(p => {
        const selected = [], overAge = [], noDob = [];
        for (const o of p.pool) {
          if (selected.length >= cycle.count) break;
          if (carry && p.taken.has(o.sno)) continue;
          if (!o.dob) { noDob.push(o); continue; }
          const age = ageOn(o.dob, on);
          (age.years < AGE_LIMIT ? selected : overAge).push({ officer: o, age });
        }
        selected.forEach(x => p.taken.add(x.officer.sno));
        return { service: p.service, selected, overAge, noDob };
      });
      return { cycle, on, results };
    });
  }

  function nextCycle(c) {
    return c.month === 'Jul' ? { month: 'Dec', year: c.year + 1 } : { month: 'Jul', year: c.year + 1 };
  }

  const api = { SERVICE_DEFAULTS, START_BATCH, AGE_LIMIT, CYCLE_DEFAULTS, PATTERN,
    ageDate, ageOn, defaultSettings, serviceList, simulate, nextCycle, missingYears };
  if (typeof module !== 'undefined') module.exports = api; else root.Rules = api;
})(this);
