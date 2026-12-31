// Run: node --test    (all officers here are invented)
const test = require('node:test'), assert = require('node:assert');
const R = require('../rules.js'), Reader = require('../reader.js');
const mk = (sno, dob, batch = 2000, service = 'IRTS') => ({ sno, name: 'O' + sno, service, batch, dob: dob && new Date(dob + 'T00:00:00Z') });
const run = (list, cycles, opts = {}, set) => R.simulate(list, ['IRTS'], cycles, { IRTS: set || { start: list[0].sno, exclude: [] } }, opts)
  .map(c => c.results[0].selected.map(x => x.officer.sno));

test('age is counted on 1 January of the cycle year; turning 52 that day is too old', () => {
  const list = [mk(1, '1975-01-01'), mk(2, '1975-01-02'), mk(3, '1976-01-01'), mk(4, '1976-01-02')];
  assert.deepEqual(run(list, [{ month: 'Jul', year: 2027, count: 5 }]), [[2, 3, 4]]);
  assert.deepEqual(run(list, [{ month: 'Dec', year: 2028, count: 5 }]), [[4]]);
});
test('years without a cycle are reported', () => {
  assert.deepEqual(R.missingYears([{ year: 2030 }, { year: 2028 }]), [2027, 2029]);
  assert.deepEqual(R.missingYears([{ year: 2027 }]), []);
});
test('cycles run in date order without repeats, or with them when asked', () => {
  const list = [1, 2, 3].map(n => mk(n, '1985-01-01'));
  const cycles = [{ month: 'Dec', year: 2028, count: 2 }, { month: 'Jul', year: 2027, count: 2 }];
  assert.deepEqual(run(list, cycles), [[1, 2], [3]]);
  assert.deepEqual(run(list, cycles, { noRepeat: false }), [[1, 2], [1, 2]]);
});
test('start point and exclusions', () => {
  const list = [1, 2, 3, 4].map(n => mk(n, '1985-01-01'));
  assert.deepEqual(run(list, [{ month: 'Jul', year: 2027, count: 9 }], {}, { start: 2, exclude: [3] }), [[2, 4]]);
});
test('default start: IRTS 164, otherwise first of batch 2000', () => {
  const list = [mk(161, '1980-01-01', 1999), mk(162, '1980-01-01'), mk(163, '1980-01-01'), mk(164, '1980-01-01'), mk(300, '1980-01-01', 1999, 'IRAS'), mk(301, '1980-01-01', 2000, 'IRAS')];
  assert.deepEqual(R.defaultSettings(list, 'IRTS'), { start: 164, exclude: [162, 163] });
  assert.deepEqual(R.defaultSettings(list, 'IRAS'), { start: 301, exclude: [] });
});
test('csv: quoted header line break, allotment year fallback, date formats', () => {
  const csv = 'S.No.,NAME,DOB,BATCH,"Allottment\n Year",Service\n1,"A, B",03/04/1980,2001,,IRTS\n2,C,31-Dec-1981,,2007,irts\n';
  const { officers } = Reader.toOfficers(Reader.parseCsv(csv));
  assert.equal(officers[0].name, 'A, B');
  assert.equal(officers[0].dob.toISOString().slice(0, 10), '1980-04-03');
  assert.equal(officers[1].batch, 2007);
  assert.equal(officers[1].service, 'IRTS');
  assert.equal(officers[1].dob.toISOString().slice(0, 10), '1981-12-31');
});
