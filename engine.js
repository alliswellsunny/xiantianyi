// 先天易：起卦、取人、年龄、象的规则核心。
// 浏览器里挂成全局 XianTian，Node 里用 require 引入，两边共用同一份规则。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XianTian = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 规则一改就换版本号。每条记录都存下断语当时用的版本，旧记录不会被新规则改写。
  const RULES_VERSION = '2026-12-12';

  // 先天数 -> 卦。lines 自下而上，1 为阳爻，0 为阴爻。
  // ageLo 是这一卦年龄段的下限，每段 20 岁，乾坤是 60 岁以上。
  const GUA = {
    1: { name: '乾', image: '天', wx: '金', sex: '男', ageLo: 60, lines: [1, 1, 1] },
    2: { name: '兑', image: '泽', wx: '金', sex: '女', ageLo: 0, lines: [1, 1, 0] },
    3: { name: '离', image: '火', wx: '火', sex: '女', ageLo: 20, lines: [1, 0, 1] },
    4: { name: '震', image: '雷', wx: '木', sex: '男', ageLo: 40, lines: [1, 0, 0] },
    5: { name: '巽', image: '风', wx: '木', sex: '女', ageLo: 40, lines: [0, 1, 1] },
    6: { name: '坎', image: '水', wx: '水', sex: '男', ageLo: 20, lines: [0, 1, 0] },
    7: { name: '艮', image: '山', wx: '土', sex: '男', ageLo: 0, lines: [0, 0, 1] },
    8: { name: '坤', image: '地', wx: '土', sex: '女', ageLo: 60, lines: [0, 0, 0] },
  };

  // 六十四卦名：HEX_NAMES[上卦数][下卦数]，下标 0 不用。
  const HEX_NAMES = [
    null,
    [null, '乾为天', '天泽履', '天火同人', '天雷无妄', '天风姤', '天水讼', '天山遁', '天地否'],
    [null, '泽天夬', '兑为泽', '泽火革', '泽雷随', '泽风大过', '泽水困', '泽山咸', '泽地萃'],
    [null, '火天大有', '火泽睽', '离为火', '火雷噬嗑', '火风鼎', '火水未济', '火山旅', '火地晋'],
    [null, '雷天大壮', '雷泽归妹', '雷火丰', '震为雷', '雷风恒', '雷水解', '雷山小过', '雷地豫'],
    [null, '风天小畜', '风泽中孚', '风火家人', '风雷益', '巽为风', '风水涣', '风山渐', '风地观'],
    [null, '水天需', '水泽节', '水火既济', '水雷屯', '水风井', '坎为水', '水山蹇', '水地比'],
    [null, '山天大畜', '山泽损', '山火贲', '山雷颐', '山风蛊', '山水蒙', '艮为山', '山地剥'],
    [null, '地天泰', '地泽临', '地火明夷', '地雷复', '地风升', '地水师', '地山谦', '坤为地'],
  ];

  const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
  const KE = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };

  // 取人依据。统计页按这个分组，看哪一条规则经得起新案例。
  const BASIS = {
    pure: '上下同卦',
    ke: '相克，取克的一方',
    sheng: '相生，取被生的一方',
    shengFemale: '两个女卦相生，取生的一方',
    bihe: '比和，取乾或坤',
    biheWood: '比和（震巽），暂取震',
  };

  // 卦带出来的颜色和随身特征。
  // source 说明这条是谁定的：老师讲过的，还是从案例里暂时归出来的。
  const FEATURES = [
    { key: 'black', label: '黑色', kind: 'color', gua: [6], source: '老师定' },
    { key: 'gold', label: '金色', kind: 'color', gua: [1], source: '老师定' },
    { key: 'white', label: '白色', kind: 'color', gua: [1, 2], source: '乾的案例里见到的是白；兑同属金，暂定' },
    { key: 'red', label: '赤色', kind: 'color', gua: [3], source: '老师定' },
    { key: 'yellow', label: '黄色或土黄色', kind: 'color', gua: [8], source: '老师定' },
    { key: 'gray', label: '灰色', kind: 'color', gua: [7], source: '只有第 5 例，暂定' },
    { key: 'phone', label: '手机或电子产品', kind: 'tag', gua: [2, 3], source: '案例归纳' },
    { key: 'carry', label: '提着或背着东西', kind: 'tag', gua: [7], source: '案例归纳' },
    { key: 'vehicle', label: '骑车或奔跑', kind: 'tag', gua: [4], source: '只有第 4 例，暂定' },
    { key: 'bald', label: '秃顶或发少', kind: 'tag', gua: [5], source: '只有第 8 例，暂定' },
  ];

  // 断语和实情可以用的全部选项。比 FEATURES 多出卦里还没归出来的颜色。
  const OBSERVABLE = {
    colors: [
      { key: 'red', label: '赤' },
      { key: 'orange', label: '橙' },
      { key: 'yellow', label: '黄' },
      { key: 'green', label: '绿' },
      { key: 'cyan', label: '青' },
      { key: 'blue', label: '蓝' },
      { key: 'purple', label: '紫' },
      { key: 'black', label: '黑' },
      { key: 'white', label: '白' },
      { key: 'gray', label: '灰' },
      { key: 'gold', label: '金' },
      { key: 'pink', label: '粉' },
      { key: 'brown', label: '棕' },
    ],
    tags: [
      { key: 'phone', label: '拿着手机' },
      { key: 'carry', label: '提着或背着包、袋、箱' },
      { key: 'vehicle', label: '骑车或奔跑' },
      { key: 'bald', label: '秃顶或发少' },
    ],
  };

  const BANDS = [0, 20, 40, 60];

  const YAO = ['初', '二', '三', '四', '五', '上'];

  // 给卦的文字，如“上艮下坤”“上艮下坤，三爻动”。
  function guaText(c) {
    const text = '上' + GUA[c.upper].name + '下' + GUA[c.lower].name;
    return c.moving ? text + '，' + YAO[c.moving - 1] + '爻动' : text;
  }

  // 数字归卦：过 8 除 8，整除作 8（坤）。
  function toGua(n) {
    return n % 8 || 8;
  }

  // 数字归爻：过 6 除 6，整除作 6（上爻）。
  function toLine(n) {
    return n % 6 || 6;
  }

  // 把输入里的数字挑出来，全角数字也认。
  function digitChars(raw) {
    const half = String(raw == null ? '' : raw).replace(/[０-９]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - 0xfee0)
    );
    return half.match(/\d/g) || [];
  }

  // 起卦。mode 为 'time'（时间）或 'number'（号码）。
  // 返回 { error } 或 { lowerDigit, upperDigit, lower, upper, moving, movingFrom, notes }。
  function cast(mode, raw) {
    let chars = digitChars(raw);
    while (chars.length && chars[0] === '0') chars.shift();
    let digits = chars.map(Number).filter((d) => d !== 0);
    if (!digits.length) return { error: '没有可用的数字。0 不成卦，请换一个数或时间。' };

    const notes = [];
    let lowerDigit;
    let upperDigit;
    let moving;
    let movingFrom = 'sum';

    if (mode === 'time') {
      // 时间：去掉 0，取最后两个数，前一个作下卦，后一个作上卦。
      if (digits.length >= 2) {
        [lowerDigit, upperDigit] = digits.slice(-2);
      } else {
        lowerDigit = upperDigit = digits[0];
        notes.push('时间里只有一个非零数字，上下同用。这种取法还没有案例验证。');
      }
      // 有案例的只有“分钟十位是 0”（4 点 04 分、5 点 01 分）这一种去 0。
      const tailHasZero = chars.slice(-2).includes('0');
      const confirmed = chars.length === 3 && chars[1] === '0' && chars[2] !== '0';
      if (digits.length >= 2 && tailHasZero && !confirmed) {
        notes.push('这个时间去掉 0 的位置还没有案例验证（有案例的只有分钟十位是 0）。');
      }
    } else {
      if (chars.includes('0')) notes.push('号码里的 0 按去掉处理，还没有案例验证。');
      if (digits.length > 3) {
        digits = digits.slice(-3);
        notes.push('号码超过三位，只取了最后三位 ' + digits.join('') + '。');
      }
      if (digits.length === 3) {
        // 三位号码：第一位下卦，第二位上卦，第三位动爻。
        [lowerDigit, upperDigit] = digits;
        moving = toLine(digits[2]);
        movingFrom = 'third';
        if (digits[2] > 6) notes.push('第三位大于 6，按除 6 取余，还没有案例验证。');
      } else if (digits.length === 2) {
        [lowerDigit, upperDigit] = digits;
        notes.push('两位号码还没有案例，按时间的取法处理。');
      } else {
        lowerDigit = upperDigit = digits[0];
      }
    }

    const lower = toGua(lowerDigit);
    const upper = toGua(upperDigit);
    if (movingFrom === 'sum') {
      // 两个数：两卦数相加除 6。
      moving = toLine(lower + upper);
      const rawMoving = toLine(lowerDigit + upperDigit);
      if (rawMoving !== moving) {
        notes.push(
          '含 9：动爻按卦数相加（9 作 1）是第 ' + moving + ' 爻；按原数相加是第 ' + rawMoving + ' 爻。用哪个还没定，这里用前者。'
        );
      }
    }

    return { lowerDigit, upperDigit, lower, upper, moving, movingFrom, notes };
  }

  // 取人：两卦里哪一卦是要看的人。
  function pickPerson(lower, upper) {
    if (lower === upper) return { gua: lower, basis: 'pure' };
    const a = GUA[lower];
    const b = GUA[upper];
    if (a.wx === b.wx) {
      const parent = [lower, upper].find((n) => n === 1 || n === 8);
      if (parent) return { gua: parent, basis: 'bihe' };
      return { gua: 4, basis: 'biheWood', untested: true };
    }
    if (KE[a.wx] === b.wx) return { gua: lower, basis: 'ke' };
    if (KE[b.wx] === a.wx) return { gua: upper, basis: 'ke' };
    const giver = SHENG[a.wx] === b.wx ? lower : upper;
    const taker = giver === lower ? upper : lower;
    if (a.sex === '女' && b.sex === '女') return { gua: giver, basis: 'shengFemale' };
    return { gua: taker, basis: 'sheng' };
  }

  // 直接给卦：不从数字起卦，上下卦和动爻直接给定。动爻可以不给。
  function fromGua(input) {
    const g = input && typeof input === 'object' ? input : {};
    const upper = Number(g.upper);
    const lower = Number(g.lower);
    const isGua = (n) => Number.isInteger(n) && n >= 1 && n <= 8;
    if (!isGua(upper) || !isGua(lower)) return { error: '请选上卦和下卦。' };
    let moving = null;
    if (g.moving != null && g.moving !== '') {
      moving = Number(g.moving);
      if (!Number.isInteger(moving) || moving < 1 || moving > 6) return { error: '动爻要在初爻到上爻之间。' };
    }
    return {
      lowerDigit: lower,
      upperDigit: upper,
      lower,
      upper,
      moving,
      movingFrom: moving ? 'given' : 'none',
      notes: [],
    };
  }

  // 年龄：动爻在所在三爻里排第几，就从年龄段下限起算第几档，一档约 7 岁。
  // 没有动爻时不分档，只断到 20 岁一段。
  function ageOf(guaNum, moving) {
    const lo0 = GUA[guaNum].ageLo;
    const bandHi = lo0 === 60 ? null : lo0 + 20;
    if (moving == null) return { tier: null, bandLo: lo0, bandHi, lo: lo0, hi: bandHi };
    const tier = ((moving - 1) % 3) + 1;
    return {
      tier,
      bandLo: lo0,
      bandHi,
      lo: lo0 + (tier - 1) * 7,
      hi: tier < 3 ? lo0 + tier * 7 : bandHi,
    };
  }

  // 完整断语。mode 为 'time'、'number' 或 'gua'（直接给卦，input 是 { upper, lower, moving }）。
  // ask 为 'next'（下一个人）或 'nth'（第几个人，用动爻数）。
  function predict(mode, input, ask) {
    const m = mode === 'time' || mode === 'gua' ? mode : 'number';
    const c = m === 'gua' ? fromGua(input) : cast(m, input);
    if (c.error) return { error: c.error };
    if (ask === 'nth' && c.moving == null) {
      return { error: '看第几个人要用动爻定序数。没有动爻时请选「看下一个人」。' };
    }
    const picked = pickPerson(c.lower, c.upper);
    const g = GUA[picked.gua];
    const inHex = [c.lower, c.upper];
    const features = FEATURES.filter((f) => f.gua.some((n) => inHex.includes(n))).map((f) => ({
      key: f.key,
      label: f.label,
      kind: f.kind,
      from: f.gua.filter((n) => inHex.includes(n)),
    }));
    const notes = c.notes.slice();
    if (picked.untested) notes.push('震巽比和取哪一方还没有案例，暂取震。');
    return {
      rulesVersion: RULES_VERSION,
      mode: m,
      raw: m === 'gua' ? guaText(c) : String(input).trim(),
      ask: ask === 'nth' ? 'nth' : 'next',
      digits: [c.lowerDigit, c.upperDigit],
      lower: c.lower,
      upper: c.upper,
      name: HEX_NAMES[c.upper][c.lower],
      moving: c.moving,
      movingFrom: c.movingFrom,
      ordinal: ask === 'nth' ? c.moving : null,
      person: { gua: picked.gua, name: g.name, sex: g.sex, basis: picked.basis },
      age: ageOf(picked.gua, c.moving),
      features,
      notes,
    };
  }

  // 锁定前手动改断语颜色。keys 是要断的颜色；规则带出的保留来源卦，手加的 from 为空。
  function withColors(prediction, keys) {
    const picked = Array.isArray(keys) ? keys : [];
    const ruleColors = prediction.features.filter((f) => f.kind === 'color');
    const colors = OBSERVABLE.colors
      .filter((c) => picked.includes(c.key))
      .map((c) => ruleColors.find((f) => f.key === c.key) || { key: c.key, label: c.label + '色', kind: 'color', from: [] });
    const tags = prediction.features.filter((f) => f.kind !== 'color');
    return Object.assign({}, prediction, { features: colors.concat(tags) });
  }

  // 年龄归段：0、20、40、60。
  function bandOf(age) {
    if (age == null || Number.isNaN(age)) return null;
    if (age < 20) return 0;
    if (age < 40) return 20;
    if (age < 60) return 40;
    return 60;
  }

  // 用实情给一条断语打分。没有记的项目是 null，不算命中也不算落空。
  // near：看起来的年龄落在细档上下各放宽一档（7 岁）之内。
  function score(prediction, observed) {
    const o = observed || {};
    const band = o.band != null ? o.band : bandOf(o.age);
    const age = prediction.age;
    let near = null;
    if (o.age != null && age.tier != null) {
      near = o.age >= age.lo - 7 && (age.hi == null || o.age <= age.hi + 7);
    }
    const seen = new Set([].concat(o.colors || [], o.tags || []));
    const features = {};
    prediction.features.forEach((f) => {
      features[f.key] = seen.has(f.key);
    });
    return {
      sex: o.sex ? o.sex === prediction.person.sex : null,
      band: band != null ? band === age.bandLo : null,
      near,
      features,
    };
  }

  return {
    RULES_VERSION,
    GUA,
    HEX_NAMES,
    BASIS,
    FEATURES,
    OBSERVABLE,
    BANDS,
    YAO,
    toGua,
    toLine,
    cast,
    fromGua,
    pickPerson,
    ageOf,
    predict,
    withColors,
    bandOf,
    score,
  };
});
