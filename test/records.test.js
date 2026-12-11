const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../public/records.js');

const T0 = '2026-12-12T01:00:00.000Z';
const T1 = '2026-12-12T01:05:00.000Z';
const T2 = '2026-12-12T01:10:00.000Z';

function locked(raw) {
  return R.createPrediction({ mode: 'time', raw: raw || '5:28', ask: 'next', place: '公交站' }, T0);
}

const copy = (x) => JSON.parse(JSON.stringify(x));

test('锁定时带上手改的断语颜色', () => {
  const body = { mode: 'number', raw: '296', ask: 'next' };
  const said = (r) => r.prediction.features.filter((f) => f.kind === 'color').map((f) => f.key);
  assert.deepEqual(said(R.createPrediction(body, T0)), ['gold', 'white']);
  assert.deepEqual(said(R.createPrediction(Object.assign({ colors: ['black'] }, body), T0)), ['black']);
  const imported = R.mergeImport([], [R.createPrediction(Object.assign({ colors: ['black'] }, body), T0)]);
  assert.equal(imported.added, 1);
});

test('新记录全部导入', () => {
  const a = locked();
  const b = R.createBaseline({ observed: { sex: '男', age: 40 } }, T0);
  const result = R.mergeImport([], R.exportPayload([a, b], T1));
  assert.deepEqual([result.added, result.updated, result.unchanged, result.invalid], [2, 0, 0, 0]);
  assert.deepEqual(result.records.map((r) => r.id), [a.id, b.id]);
});

test('也接受直接是记录列表的文件', () => {
  const result = R.mergeImport([], [locked()]);
  assert.equal(result.added, 1);
});

test('同一条：导入的已核对，本地还是待观察，用导入的', () => {
  const local = locked();
  const remote = copy(local);
  R.observe([remote], remote.id, { sex: '女', age: 66 }, T1);
  const result = R.mergeImport([local], [remote]);
  assert.deepEqual([result.added, result.updated], [0, 1]);
  assert.equal(result.records[0].status, 'done');
  assert.equal(result.records[0].observed.age, 66);
});

test('同一条：本地已核对，导入的还是待观察，不倒退', () => {
  const local = locked();
  const remote = copy(local);
  R.observe([local], local.id, { sex: '女', age: 66 }, T1);
  const result = R.mergeImport([local], [remote]);
  assert.deepEqual([result.updated, result.unchanged], [0, 1]);
  assert.equal(result.records[0].status, 'done');
});

test('同一条都核对过：用后改的那份', () => {
  const local = locked();
  R.observe([local], local.id, { sex: '女', age: 50 }, T1);
  const remote = copy(local);
  R.observe([remote], remote.id, { sex: '女', age: 66 }, T2);
  assert.equal(R.mergeImport([local], [remote]).records[0].observed.age, 66);
  assert.equal(R.mergeImport([remote], [local]).records[0].observed.age, 66);
});

test('导入不能改掉已锁定的断语', () => {
  const local = locked();
  const remote = copy(local);
  R.observe([remote], remote.id, { sex: '女' }, T1);
  remote.prediction.person.sex = '男';
  remote.lockedAt = T2;
  const merged = R.mergeImport([local], [remote]).records[0];
  assert.equal(merged.status, 'done');
  assert.equal(merged.prediction.person.sex, '女');
  assert.equal(merged.lockedAt, T0);
});

test('同一份文件导入两次，第二次不重复', () => {
  const file = R.exportPayload([locked(), locked('4:16')], T1);
  const first = R.mergeImport([], file);
  const second = R.mergeImport(first.records, file);
  assert.deepEqual([second.added, second.unchanged], [0, 2]);
  assert.equal(second.records.length, 2);
});

test('格式不对的记录跳过，其他照常导入', () => {
  const good = locked();
  const badPrediction = copy(locked());
  badPrediction.prediction.lower = 9;
  const badId = Object.assign(copy(locked()), { id: '../../etc' });
  const badObserved = copy(locked());
  badObserved.status = 'done';
  badObserved.observed = { sex: '不知道' };
  const result = R.mergeImport([], [good, badPrediction, badId, badObserved, null, 'x']);
  assert.deepEqual([result.added, result.invalid], [1, 5]);
});

test('导入时只留下页面用到的字段，文字截短', () => {
  const r = copy(locked());
  r.extra = '<script>';
  r.prediction.extra = '<script>';
  r.prediction.name = '很长很长很长很长很长很长的卦名';
  r.place = 'x'.repeat(100);
  const out = R.mergeImport([], [r]).records[0];
  assert.equal(out.extra, undefined);
  assert.equal(out.prediction.extra, undefined);
  assert.equal(out.prediction.name.length, 10);
  assert.equal(out.place.length, 40);
});

test('不是先天易的文件直接拒绝', () => {
  assert.throws(() => R.mergeImport([], { hello: 1 }), /不是先天易导出的记录/);
  assert.throws(() => R.mergeImport([], null), /不是先天易导出的记录/);
});

test('作废的记录可以导入', () => {
  const r = locked();
  R.voidPrediction([r], r.id, '没人出来', T1);
  const out = R.mergeImport([], [copy(r)]).records[0];
  assert.deepEqual([out.status, out.voidReason, out.voidedAt], ['void', '没人出来', T1]);
});
