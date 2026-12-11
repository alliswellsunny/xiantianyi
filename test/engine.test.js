const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../public/engine.js');
const history = require('../public/history.js');

// 把断语里的卦写成老师报卦的形式，如“上艮下乾”。
function shape(p) {
  return '上' + X.GUA[p.upper].name + '下' + X.GUA[p.lower].name;
}

test('历史案例：起卦和老师报的卦一致', () => {
  for (const c of history) {
    const p = X.predict(c.mode, c.raw, c.ask);
    assert.equal(p.error, undefined, '第 ' + c.no + ' 例应能起卦');
    if (c.no === 10) continue; // 723 老师报的上下和公式相反，单独测
    assert.equal(shape(p), c.reported, '第 ' + c.no + ' 例');
  }
});

test('第 10 例 723 按公式是下艮上兑，和老师报的上艮下兑相反', () => {
  const p = X.predict('number', '723', 'next');
  assert.equal(shape(p), '上兑下艮');
  assert.equal(p.name, '泽山咸');
  assert.equal(p.person.name, '兑'); // 取人不受上下位置影响
});

test('历史案例：取人的性别全部和实情一致', () => {
  for (const c of history) {
    const p = X.predict(c.mode, c.raw, c.ask);
    assert.equal(p.person.sex, c.observed.sex, '第 ' + c.no + ' 例');
  }
});

test('历史案例：取人的卦', () => {
  const expected = {
    1: '乾', 2: '坤', 3: '兑', 4: '震', 5: '震', 6: '离', 7: '乾', 8: '乾',
    9: '坎', 10: '兑', 11: '离', 12: '坤', 13: '离', 14: '坤', 15: '坤', 16: '乾', 17: '离',
  };
  for (const c of history) {
    const p = X.predict(c.mode, c.raw, c.ask);
    assert.equal(p.person.name, expected[c.no], '第 ' + c.no + ' 例');
  }
});

test('动爻和序数：三次应验的第几个人', () => {
  assert.equal(X.predict('number', '973', 'nth').ordinal, 3);
  assert.equal(X.predict('time', '4:04', 'nth').ordinal, 2);
  assert.equal(X.predict('time', '7:51', 'nth').ordinal, 6); // 5+1=6，整除作上爻
  assert.equal(X.predict('time', '12:38', 'nth').ordinal, 5); // 3+8=11，余 5
  assert.equal(X.predict('time', '12:38', 'next').ordinal, null);
});

test('卦名', () => {
  assert.equal(X.predict('number', '973', 'nth').name, '山天大畜');
  assert.equal(X.predict('time', '5:28', 'next').name, '地泽临');
  assert.equal(X.predict('time', '4:16', 'next').name, '水天需');
  assert.equal(X.predict('time', '12:38', 'nth').name, '地火明夷');
  assert.equal(X.predict('time', '2:34', 'next').name, '雷火丰');
});

test('9 除 8 余 1 作乾', () => {
  const p = X.predict('time', '3:29', 'next');
  assert.equal(p.lower, 2);
  assert.equal(p.upper, 1);
  assert.ok(p.notes.some((n) => n.includes('含 9')));
});

test('时间去 0：点钟顶上来作下卦', () => {
  const p = X.predict('time', '5:01', 'next');
  assert.deepEqual([p.lower, p.upper], [5, 1]);
  assert.deepEqual(p.notes, []);
  const q = X.predict('time', '05:01', 'next'); // 前面补 0 的写法结果相同
  assert.deepEqual([q.lower, q.upper], [5, 1]);
  assert.deepEqual(q.notes, []);
});

test('时间的各种写法结果相同', () => {
  const base = X.predict('time', '5:28', 'next');
  for (const raw of ['5点28分', '5：28', '528', '５点２８', '17:28']) {
    const p = X.predict('time', raw, 'next');
    assert.deepEqual([p.lower, p.upper, p.moving], [base.lower, base.upper, base.moving], raw);
  }
});

test('没有案例的取法会给出提示', () => {
  assert.ok(X.predict('time', '5:30', 'next').notes.length > 0); // 分钟个位是 0
  assert.ok(X.predict('time', '10:00', 'next').notes.length > 0); // 只剩一个数
  assert.ok(X.predict('number', '28', 'next').notes.length > 0); // 两位号码
  assert.ok(X.predict('number', '903', 'next').notes.length > 0); // 号码含 0
  assert.ok(X.predict('number', '128', 'next').notes.length > 0); // 第三位大于 6
});

test('号码超过三位取最后三位', () => {
  const p = X.predict('number', '京A·88973', 'nth');
  assert.equal(p.name, '山天大畜');
  assert.equal(p.moving, 3);
});

test('没有数字或全是 0 时不能起卦', () => {
  assert.ok(X.predict('time', '0:00', 'next').error);
  assert.ok(X.predict('number', '', 'next').error);
  assert.ok(X.predict('number', 'abc', 'next').error);
});

test('年龄：动爻定档，一档 7 岁', () => {
  // 第 17 例，老师的原例：3+4 余 1，离的第一爻，27 以内
  const a = X.predict('time', '2:34', 'next').age;
  assert.deepEqual([a.tier, a.lo, a.hi, a.bandLo, a.bandHi], [1, 20, 27, 20, 40]);
  // 4 点 04 分：二爻，震第 2 档
  const b = X.predict('time', '4:04', 'nth').age;
  assert.deepEqual([b.tier, b.lo, b.hi], [2, 47, 54]);
  // 上卦的四、五、上爻同样算第 1、2、3 档
  const c = X.predict('time', '5:28', 'next').age; // 四爻，坤第 1 档
  assert.deepEqual([c.tier, c.lo, c.hi], [1, 60, 67]);
  // 乾坤第 3 档没有上限
  const d = X.predict('time', '7:51', 'nth').age;
  assert.deepEqual([d.tier, d.lo, d.hi, d.bandHi], [3, 74, null, null]);
  // 其他卦第 3 档封顶在年龄段上限
  const e = X.predict('number', '723', 'next').age; // 兑，第 3 档
  assert.deepEqual([e.tier, e.lo, e.hi], [3, 14, 20]);
});

test('历史案例收齐 17 例', () => {
  assert.deepEqual(history.map((c) => c.no), Array.from({ length: 17 }, (_, i) => i + 1));
});

test('直接给卦：第 15 例剥卦，没有动爻', () => {
  const p = X.predict('gua', { upper: 7, lower: 8, moving: null }, 'next');
  assert.equal(p.name, '山地剥');
  assert.equal(p.raw, '上艮下坤');
  assert.equal(p.moving, null);
  assert.equal(p.ordinal, null);
  assert.equal(p.person.name, '坤');
  assert.deepEqual([p.age.tier, p.age.lo, p.age.hi], [null, 60, null]);
  // 没有动爻时不打年龄细档
  assert.equal(X.score(p, { sex: '女', age: 70 }).near, null);
  assert.equal(X.score(p, { sex: '女', age: 70 }).band, true);
});

test('直接给卦：给了动爻就照常分档和定序数', () => {
  const p = X.predict('gua', { upper: '7', lower: '8', moving: '3' }, 'nth');
  assert.equal(p.raw, '上艮下坤，三爻动');
  assert.equal(p.ordinal, 3);
  assert.deepEqual([p.age.tier, p.age.lo], [3, 74]);
  const q = X.predict('gua', { upper: 3, lower: 3, moving: '' }, 'next'); // 动爻空字符串当作不定
  assert.equal(q.moving, null);
  assert.equal(q.age.hi, 40);
});

test('直接给卦：不完整或不合法时报错', () => {
  assert.ok(X.predict('gua', { upper: 7 }, 'next').error);
  assert.ok(X.predict('gua', { upper: 9, lower: 1 }, 'next').error);
  assert.ok(X.predict('gua', { upper: 7, lower: 8, moving: 7 }, 'next').error);
  assert.ok(X.predict('gua', null, 'next').error);
  assert.match(X.predict('gua', { upper: 7, lower: 8 }, 'nth').error, /动爻/);
});

test('取人依据', () => {
  assert.equal(X.pickPerson(2, 2).basis, 'pure');
  assert.equal(X.pickPerson(3, 1).basis, 'ke'); // 离火克乾金
  assert.equal(X.pickPerson(1, 6).basis, 'sheng'); // 乾金生坎水
  assert.equal(X.pickPerson(2, 8).basis, 'shengFemale'); // 坤土生兑金
  assert.equal(X.pickPerson(2, 1).basis, 'bihe'); // 乾兑同金
  assert.equal(X.pickPerson(8, 7).gua, 8); // 剥卦：艮坤同土，取坤
  assert.equal(X.pickPerson(4, 5).basis, 'biheWood');
});

test('卦带出的象', () => {
  const keys = (p) => p.features.map((f) => f.key).sort();
  assert.deepEqual(keys(X.predict('time', '4:16', 'next')), ['black', 'gold', 'white']); // 坎、乾
  assert.deepEqual(keys(X.predict('time', '4:47', 'next')), ['carry', 'gray', 'vehicle']); // 震、艮
  assert.deepEqual(keys(X.predict('time', '12:38', 'nth')), ['phone', 'red', 'yellow']); // 离、坤
});

test('颜色选项是赤橙黄绿青蓝紫黑白灰金粉棕', () => {
  assert.equal(X.OBSERVABLE.colors.map((c) => c.label).join(''), '赤橙黄绿青蓝紫黑白灰金粉棕');
  const colorKeys = X.OBSERVABLE.colors.map((c) => c.key);
  X.FEATURES.filter((f) => f.kind === 'color').forEach((f) => assert.ok(colorKeys.includes(f.key), f.key));
});

test('锁定前手改断语颜色', () => {
  const p = X.predict('number', '296', 'next'); // 天泽履，规则带出金、白
  const q = X.withColors(p, ['black', 'white']);
  const colors = q.features.filter((f) => f.kind === 'color');
  assert.deepEqual(colors.map((f) => f.key), ['black', 'white']);
  assert.deepEqual(colors[0], { key: 'black', label: '黑色', kind: 'color', from: [] });
  assert.deepEqual(colors[1].from, [1, 2]); // 规则带出的保留来源卦
  assert.ok(q.features.some((f) => f.key === 'phone')); // 特征不受影响
  assert.ok(p.features.some((f) => f.key === 'gold')); // 原断语不被改动
  assert.deepEqual(X.withColors(p, []).features.filter((f) => f.kind === 'color'), []);
  assert.deepEqual(X.withColors(p, ['nope']).features.filter((f) => f.kind === 'color'), []);
  assert.equal(X.score(q, { sex: '男', age: 66, colors: ['black'], tags: [] }).features.black, true);
});

test('打分', () => {
  const p = X.predict('time', '2:34', 'next'); // 离，女，20–27
  const hit = X.score(p, { sex: '女', age: 25, colors: ['red'], tags: [] });
  assert.deepEqual(hit, { sex: true, band: true, near: true, features: { red: true, phone: false, vehicle: false } });
  // 看起来 33 岁：细档外，但在放宽一档之内
  assert.equal(X.score(p, { sex: '女', age: 33 }).near, true);
  // 看起来 45 岁：年龄段和细档都不中
  const miss = X.score(p, { sex: '男', age: 45 });
  assert.deepEqual([miss.sex, miss.band, miss.near], [false, false, false]);
  // 只记了年龄段、没记岁数：细档不打分
  const bandOnly = X.score(p, { sex: '女', band: 20 });
  assert.deepEqual([bandOnly.band, bandOnly.near], [true, null]);
  // 什么都没记：全部不打分
  const empty = X.score(p, {});
  assert.deepEqual([empty.sex, empty.band, empty.near], [null, null, null]);
});

test('年龄归段', () => {
  assert.deepEqual([0, 19, 20, 39, 40, 59, 60, 85].map(X.bandOf), [0, 0, 20, 20, 40, 40, 60, 60]);
  assert.equal(X.bandOf(null), null);
});
