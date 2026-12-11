// 记录的建立、核对、作废、导入合并。Mac 上的服务和手机上的单机版共用这一份。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.XianTianRecords = factory(root.XianTian);
})(typeof self !== 'undefined' ? self : this, function (X) {
  'use strict';

  const EXPORT_APP = 'xiantianyi';
  const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  // 抛出带状态码的错误：Mac 上的服务把它转成 HTTP 状态，手机版直接显示 message。
  function fail(status, message) {
    const err = new Error(message);
    err.status = status;
    throw err;
  }

  function uuid() {
    const c = globalThis.crypto;
    if (typeof c.randomUUID === 'function') return c.randomUUID();
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function cleanText(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
  }

  // 校验并整理实情。性别必填，其余选填。
  function cleanObserved(input) {
    const o = input && typeof input === 'object' ? input : {};
    if (o.sex !== '男' && o.sex !== '女') fail(400, '请先选性别。');

    let age = null;
    if (o.age !== null && o.age !== undefined && o.age !== '') {
      age = Number(o.age);
      if (!Number.isFinite(age) || age < 0 || age > 120) fail(400, '岁数要填 0 到 120 之间的数。');
      age = Math.round(age);
    }
    // 填了岁数就以岁数为准；没填才用手选的年龄段。
    const band = age !== null ? X.bandOf(age) : X.BANDS.includes(o.band) ? o.band : null;

    const pick = (list, options) =>
      Array.isArray(list) ? options.map((x) => x.key).filter((k) => list.includes(k)) : [];

    return {
      sex: o.sex,
      age,
      band,
      colors: pick(o.colors, X.OBSERVABLE.colors),
      tags: pick(o.tags, X.OBSERVABLE.tags),
      note: cleanText(o.note, 500),
    };
  }

  // 锁定一条断语。断语按规则算出后存下，之后不能再改。
  // body.colors 给了就用它作断语颜色（锁定前手改的），没给就用规则带出的。
  function createPrediction(body, now) {
    const b = body || {};
    const mode = b.mode === 'number' || b.mode === 'gua' ? b.mode : 'time';
    const input = mode === 'gua' ? b.gua : cleanText(b.raw, 40);
    let prediction = X.predict(mode, input, b.ask);
    if (prediction.error) fail(400, prediction.error);
    if (Array.isArray(b.colors)) prediction = X.withColors(prediction, b.colors);
    return {
      id: uuid(),
      type: 'predict',
      status: 'pending',
      lockedAt: now,
      place: cleanText(b.place, 40),
      prediction,
      observed: null,
    };
  }

  // 对照记录：不起卦，只记下一个人的实情，用来算基准比例。
  function createBaseline(body, now) {
    const b = body || {};
    return {
      id: uuid(),
      type: 'baseline',
      status: 'done',
      lockedAt: now,
      observedAt: now,
      place: cleanText(b.place, 40),
      observed: cleanObserved(b.observed),
    };
  }

  function findRecord(records, id) {
    const record = records.find((r) => r.id === id);
    if (!record) fail(404, '找不到这条记录。');
    return record;
  }

  // 记实情或改实情。改的时候保留第一次核对的时间。
  function observe(records, id, observed, now) {
    const record = findRecord(records, id);
    if (record.status === 'void') fail(409, '这条已经作废，不能再记实情。');
    record.observed = cleanObserved(observed);
    if (record.status === 'done') {
      record.updatedAt = now;
    } else {
      record.status = 'done';
      record.observedAt = now;
    }
    return record;
  }

  function voidPrediction(records, id, reason, now) {
    const record = findRecord(records, id);
    if (record.type !== 'predict' || record.status !== 'pending') fail(409, '只有还没记实情的断语可以作废。');
    record.status = 'void';
    record.voidedAt = now;
    record.voidReason = cleanText(reason, 200);
    return record;
  }

  function exportPayload(records, now) {
    return { app: EXPORT_APP, version: 1, exportedAt: now, records };
  }

  // ---------- 导入 ----------

  const isIso = (s) => typeof s === 'string' && s.length <= 40 && !Number.isNaN(Date.parse(s));
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  // 导入的断语逐项检查，只留下页面要用的字段。不合格就返回 null。
  function cleanPrediction(p) {
    if (!p || typeof p !== 'object') return null;
    const person = p.person && typeof p.person === 'object' ? p.person : {};
    const age = p.age && typeof p.age === 'object' ? p.age : {};
    const ok =
      ['time', 'number', 'gua'].includes(p.mode) &&
      typeof p.raw === 'string' &&
      typeof p.name === 'string' &&
      isInt(p.lower, 1, 8) &&
      isInt(p.upper, 1, 8) &&
      (p.moving === null || isInt(p.moving, 1, 6)) &&
      (p.ask === 'next' || p.ask === 'nth') &&
      (p.ordinal === null || isInt(p.ordinal, 1, 6)) &&
      (person.sex === '男' || person.sex === '女') &&
      isInt(person.gua, 1, 8) &&
      Object.prototype.hasOwnProperty.call(X.BASIS, person.basis) &&
      X.BANDS.includes(age.bandLo) &&
      isNum(age.lo) &&
      (age.hi === null || isNum(age.hi)) &&
      (age.tier === null || isInt(age.tier, 1, 3)) &&
      Array.isArray(p.features) &&
      p.features.every(
        (f) =>
          f &&
          typeof f.key === 'string' &&
          typeof f.label === 'string' &&
          (f.kind === 'color' || f.kind === 'tag') &&
          Array.isArray(f.from) &&
          f.from.every((n) => isInt(n, 1, 8))
      );
    if (!ok) return null;
    const digitsOk = Array.isArray(p.digits) && p.digits.length === 2 && p.digits.every((n) => isInt(n, 1, 9));
    return {
      rulesVersion: typeof p.rulesVersion === 'string' ? p.rulesVersion.slice(0, 20) : '',
      mode: p.mode,
      raw: p.raw.slice(0, 40),
      ask: p.ask,
      digits: digitsOk ? p.digits.slice() : [p.lower, p.upper],
      lower: p.lower,
      upper: p.upper,
      name: p.name.slice(0, 10),
      moving: p.moving,
      movingFrom: ['sum', 'third', 'given', 'none'].includes(p.movingFrom) ? p.movingFrom : p.moving ? 'sum' : 'none',
      ordinal: p.ordinal,
      person: { gua: person.gua, name: X.GUA[person.gua].name, sex: person.sex, basis: person.basis },
      age: {
        tier: age.tier,
        bandLo: age.bandLo,
        bandHi: age.bandHi === null || isNum(age.bandHi) ? age.bandHi : null,
        lo: age.lo,
        hi: age.hi,
      },
      features: p.features.map((f) => ({ key: f.key.slice(0, 20), label: f.label.slice(0, 40), kind: f.kind, from: f.from.slice() })),
      notes: Array.isArray(p.notes) ? p.notes.filter((n) => typeof n === 'string').map((n) => n.slice(0, 300)) : [],
    };
  }

  // 一条导入的记录。不合格就返回 null。
  function cleanImported(r) {
    if (!r || typeof r !== 'object' || !ID_RE.test(r.id) || !isIso(r.lockedAt)) return null;
    try {
      if (r.type === 'baseline') {
        const out = {
          id: r.id,
          type: 'baseline',
          status: 'done',
          lockedAt: r.lockedAt,
          observedAt: isIso(r.observedAt) ? r.observedAt : r.lockedAt,
          place: cleanText(r.place, 40),
          observed: cleanObserved(r.observed),
        };
        if (isIso(r.updatedAt)) out.updatedAt = r.updatedAt;
        return out;
      }
      if (r.type !== 'predict' || !['pending', 'done', 'void'].includes(r.status)) return null;
      const prediction = cleanPrediction(r.prediction);
      if (!prediction) return null;
      const out = {
        id: r.id,
        type: 'predict',
        status: r.status,
        lockedAt: r.lockedAt,
        place: cleanText(r.place, 40),
        prediction,
        observed: null,
      };
      if (r.status === 'done') {
        out.observed = cleanObserved(r.observed);
        out.observedAt = isIso(r.observedAt) ? r.observedAt : r.lockedAt;
        if (isIso(r.updatedAt)) out.updatedAt = r.updatedAt;
      }
      if (r.status === 'void') {
        out.voidedAt = isIso(r.voidedAt) ? r.voidedAt : r.lockedAt;
        out.voidReason = cleanText(r.voidReason, 200);
      }
      return out;
    } catch (err) {
      return null;
    }
  }

  // 已核对或作废的记录比待观察的新；同一状态下比最后一次改动的时间。
  function isNewer(a, b) {
    const rank = (r) => (r.status === 'pending' ? 0 : 1);
    if (rank(a) !== rank(b)) return rank(a) > rank(b);
    const stamp = (r) => [r.lockedAt, r.observedAt, r.updatedAt, r.voidedAt].filter(Boolean).sort().pop();
    return stamp(a) > stamp(b);
  }

  // 把导入的记录合并进已有记录，按 id 对上同一条。
  // 同一条断语以先锁定的那份为准，导入只能补上实情或作废。
  function mergeImport(existing, data) {
    const list = Array.isArray(data) ? data : data && Array.isArray(data.records) ? data.records : null;
    if (!list) fail(400, '这个文件不是先天易导出的记录。');
    const records = existing.slice();
    const counts = { added: 0, updated: 0, unchanged: 0, invalid: 0 };
    list.forEach((raw) => {
      const r = cleanImported(raw);
      if (!r) {
        counts.invalid++;
        return;
      }
      const i = records.findIndex((x) => x.id === r.id);
      if (i < 0) {
        records.push(r);
        counts.added++;
        return;
      }
      const current = records[i];
      if (current.type !== r.type) {
        counts.invalid++;
      } else if (isNewer(r, current)) {
        if (r.type === 'predict') {
          r.lockedAt = current.lockedAt;
          r.prediction = current.prediction;
        }
        records[i] = r;
        counts.updated++;
      } else {
        counts.unchanged++;
      }
    });
    return Object.assign({ records }, counts);
  }

  return {
    fail,
    cleanText,
    cleanObserved,
    createPrediction,
    createBaseline,
    observe,
    voidPrediction,
    exportPayload,
    cleanImported,
    mergeImport,
  };
});
