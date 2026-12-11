// 先天易记录工具的页面逻辑：起卦预览、锁定断语、记实情、记录列表、统计。
(function () {
  'use strict';

  const X = window.XianTian;
  const R = window.XianTianRecords;
  const HISTORY = window.XianTianHistory;
  const YAO = X.YAO;
  const H24_KEY = 'xiantianyi.h24';
  const STORE_KEY = 'xiantianyi.records';
  const EXPORT_KEY = 'xiantianyi.lastExport';

  // 在 Mac 上打开时记录存进 data/records.json；在别处（手机）打开时存在这个浏览器里。
  const ON_MAC = location.protocol !== 'file:' && ['localhost', '127.0.0.1'].includes(location.hostname);

  const state = { records: [], includeHistory: false };

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  const castForm = $('#cast-form');
  const rawInput = $('#raw');
  const preview = $('#preview');
  const lockBtn = $('#lock-btn');
  const pendingList = $('#pending-list');
  const h24 = $('#h24');
  const toastEl = $('#toast');

  const labelOf = (list) => Object.fromEntries(list.map((x) => [x.key, x.label]));
  const COLOR_LABEL = labelOf(X.OBSERVABLE.colors);
  const TAG_LABEL = labelOf(X.OBSERVABLE.tags);

  // ---------- 小工具 ----------

  function esc(value) {
    return String(value == null ? '' : value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  }

  async function api(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new Error('连不上 Mac 上的服务。请双击项目里的「启动.command」。');
    }
    let data = null;
    try {
      data = await res.json();
    } catch (err) {
      data = null;
    }
    if (!res.ok) throw new Error((data && data.error) || '服务出错了（' + res.status + '）。');
    return data;
  }

  // ---------- 记录存在哪里 ----------

  const macStore = {
    list: () => api('GET', '/api/records'),
    lock: (body) => api('POST', '/api/predictions', body),
    baseline: (body) => api('POST', '/api/baselines', body),
    observe: (id, observed) => api('PUT', '/api/records/' + id + '/observation', { observed }),
    void: (id, reason) => api('PUT', '/api/records/' + id + '/void', { reason }),
    importData: (data) => api('POST', '/api/import', data),
  };

  const phoneStore = (function () {
    function read() {
      let text;
      try {
        text = localStorage.getItem(STORE_KEY);
      } catch (err) {
        throw new Error('浏览器不允许保存数据。如果开着无痕浏览，请换成普通模式。');
      }
      if (!text) return [];
      let data;
      try {
        data = JSON.parse(text);
      } catch (err) {
        data = null;
      }
      // 读不出来就停下，不能用空列表覆盖掉已有的记录。
      if (!Array.isArray(data)) throw new Error('浏览器里保存的记录读不出来，为了不覆盖它，暂时不能保存新记录。');
      return data;
    }

    function write(records) {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(records));
      } catch (err) {
        throw new Error('保存失败，浏览器的存储空间可能满了。请先导出记录。');
      }
    }

    // 读出全部记录交给 change 修改，改完再写回。change 抛错时不写。
    async function update(change) {
      const records = read();
      const result = change(records, new Date().toISOString());
      write(records);
      return result;
    }

    return {
      list: async () => read(),
      lock: (body) =>
        update((records, now) => {
          const r = R.createPrediction(body, now);
          records.push(r);
          return r;
        }),
      baseline: (body) =>
        update((records, now) => {
          const r = R.createBaseline(body, now);
          records.push(r);
          return r;
        }),
      observe: (id, observed) => update((records, now) => R.observe(records, id, observed, now)),
      void: (id, reason) => update((records, now) => R.voidPrediction(records, id, reason, now)),
      importData: async (data) => {
        const result = R.mergeImport(read(), data);
        write(result.records);
        return result;
      },
    };
  })();

  const store = ON_MAC ? macStore : phoneStore;

  let toastTimer;
  function toast(message, isError) {
    toastEl.textContent = message;
    toastEl.className = 'show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.className = ''), isError ? 6000 : 3000);
  }

  function timeText(iso) {
    const d = new Date(iso);
    const two = (n) => String(n).padStart(2, '0');
    return d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日 ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }

  // ---------- 断语和实情的文字 ----------

  function ageText(a) {
    return a.hi == null ? a.lo + ' 岁以上' : a.lo + '–' + a.hi + ' 岁';
  }

  function bandText(lo) {
    return lo === 60 ? '60 岁以上' : lo + '–' + (lo + 20) + ' 岁';
  }

  function inputText(p) {
    return ({ time: '时间 ', number: '号码 ', gua: '给卦 ' })[p.mode] + p.raw;
  }

  function whoText(p) {
    return p.ask === 'nth' ? '第 ' + p.ordinal + ' 个出现的人' : '下一个出现的人';
  }

  function digitText(d) {
    const g = X.GUA[X.toGua(d)].name;
    return d > 8 ? d + ' 除 8 余 ' + (d % 8) + '，是' + g : d + ' 是' + g;
  }

  function movingText(p) {
    if (p.movingFrom === 'none') return '没有给动爻，年龄只断到 20 岁一段';
    if (p.movingFrom === 'given') return '直接给定';
    if (p.movingFrom === 'third') return '号码第三位定动爻';
    const sum = p.lower + p.upper;
    const head = p.lower + ' + ' + p.upper + ' = ' + sum;
    if (sum <= 6) return head;
    return sum % 6 === 0 ? head + '，除 6 整除，作上爻' : head + '，除 6 余 ' + p.moving;
  }

  function featureText(f) {
    return f.label + '（' + (f.from.length ? f.from.map((n) => X.GUA[n].name).join('、') : '手加') + '）';
  }

  function predictionLine(p) {
    const feats = p.features.length ? '；可能有' + p.features.map((f) => f.label).join('，') : '';
    return whoText(p) + '：' + p.person.sex + '性，' + ageText(p.age) + feats;
  }

  function observedText(o) {
    const parts = [o.sex + '性'];
    if (o.age != null) parts.push('看起来约 ' + o.age + ' 岁');
    else if (o.band != null) parts.push(bandText(o.band));
    if (o.colors.length) parts.push(o.colors.map((k) => COLOR_LABEL[k]).join('、'));
    if (o.tags.length) parts.push(o.tags.map((k) => TAG_LABEL[k]).join('，'));
    if (o.note) parts.push(o.note);
    return parts.join(' · ');
  }

  // 历史案例里没写的项目补成空值，和工具记录的格式一致。
  function normObserved(o) {
    return {
      sex: o.sex || null,
      age: o.age != null ? o.age : null,
      band: o.band != null ? o.band : null,
      colors: o.colors || [],
      tags: o.tags || [],
      note: o.note || '',
    };
  }

  // ---------- 卦象和断语预览 ----------

  function hexHTML(p) {
    const lines = X.GUA[p.lower].lines.concat(X.GUA[p.upper].lines);
    let rows = '';
    for (let i = 5; i >= 0; i--) {
      const moving = i + 1 === p.moving;
      const bar = lines[i] ? '<i></i>' : '<i></i><i></i>';
      rows +=
        '<div class="yao' + (moving ? ' moving' : '') + '">' +
        '<span class="yao-name">' + YAO[i] + '爻</span>' +
        '<span class="bar">' + bar + '</span>' +
        '<span class="yao-mark">' + (moving ? '动' : '') + '</span></div>';
      if (i === 3) rows += '<div class="yao-gap"></div>';
    }
    const alt = p.name + '，上' + X.GUA[p.upper].name + '下' + X.GUA[p.lower].name + (p.moving ? '，' + YAO[p.moving - 1] + '爻动' : '');
    return '<div class="hex" role="img" aria-label="' + esc(alt) + '">' + rows + '</div>';
  }

  function predictionHTML(p) {
    const feats = p.features.length ? p.features.map(featureText).join('，') : '这两卦还没有归出颜色或特征';
    const notes = p.notes.length
      ? '<ul class="notes">' + p.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>'
      : '';
    const fact = (dt, dd) => '<div><dt>' + dt + '</dt><dd>' + dd + '</dd></div>';
    const source = p.mode === 'gua' ? '直接给卦' : '下卦 ' + digitText(p.digits[0]) + '；上卦 ' + digitText(p.digits[1]);
    const tier = p.age.tier ? '动爻定在第 ' + p.age.tier + ' 档' : '没有动爻，不分档';
    return (
      '<div class="reading">' + hexHTML(p) + '<dl class="facts">' +
      fact('卦', '<span class="main">' + esc(p.name) + '</span><span class="sub">' + source + '</span>') +
      fact('动爻', (p.moving ? YAO[p.moving - 1] + '爻' : '不定') + '<span class="sub">' + movingText(p) + '</span>') +
      fact('看谁', whoText(p)) +
      fact('断', '<span class="main">' + p.person.sex + '性，' + ageText(p.age) + '</span><span class="sub">取' + p.person.name + '卦（' + bandText(p.age.bandLo) + '），' + tier + '。依据：' + X.BASIS[p.person.basis] + '。</span>') +
      fact('象', esc(feats)) +
      '</dl></div>' + notes
    );
  }

  // 直接给卦时选的上卦、下卦、动爻。
  function guaInput() {
    const fd = new FormData(castForm);
    return { upper: fd.get('upper'), lower: fd.get('lower'), moving: fd.get('moving') || null };
  }

  // 断语颜色：卦变了才按规则重新勾，同一卦里手改的勾选保留。
  function renderColorPick(p) {
    const fieldset = $('#color-pick');
    if (!p) {
      fieldset.hidden = true;
      fieldset.dataset.rule = '';
      return;
    }
    const ruleKeys = p.features.filter((f) => f.kind === 'color').map((f) => f.key);
    const rule = p.name + ':' + ruleKeys.join(',');
    fieldset.hidden = false;
    if (fieldset.dataset.rule === rule) return;
    fieldset.dataset.rule = rule;
    $('.chips', fieldset).innerHTML = choices('checkbox', 'sayColors', X.OBSERVABLE.colors, ruleKeys);
  }

  function pickedColors() {
    return new FormData(castForm).getAll('sayColors');
  }

  function renderPreview() {
    const mode = castForm.mode.value;
    const input = mode === 'gua' ? guaInput() : rawInput.value.trim();
    const empty = mode === 'gua' ? !input.upper || !input.lower : !input;
    if (empty) {
      preview.innerHTML = '';
      renderColorPick(null);
      lockBtn.disabled = true;
      return;
    }
    const p = X.predict(mode, input, castForm.ask.value);
    if (p.error) {
      preview.innerHTML = '<p class="warn">' + esc(p.error) + '</p>';
      renderColorPick(null);
      lockBtn.disabled = true;
      return;
    }
    preview.innerHTML = predictionHTML(p);
    renderColorPick(p);
    lockBtn.disabled = false;
  }

  function syncMode() {
    const mode = castForm.mode.value;
    const isTime = mode === 'time';
    $('#raw-row').hidden = mode === 'gua';
    $('#gua-pick').hidden = mode !== 'gua';
    $('#raw-label').textContent = isTime ? '看到的时间' : '看到的号码（取尾数，最多三位）';
    rawInput.placeholder = isTime ? '例如 5:28' : '例如 973';
    $('#now-tools').hidden = !isTime;
  }

  function renderGuaPick() {
    const guaOptions = Object.keys(X.GUA).map((n) => ({ key: n, label: X.GUA[n].name + '（' + X.GUA[n].image + '）' }));
    const movingOptions = [{ key: '', label: '不定' }].concat(YAO.map((y, i) => ({ key: String(i + 1), label: y + '爻' })));
    const group = (legend, name, options, selected) =>
      '<fieldset class="pick"><legend>' + legend + '</legend><div class="chips">' + choices('radio', name, options, selected) + '</div></fieldset>';
    let hexOptions = '<option value="">选一卦，或在下面分别选上卦、下卦</option>';
    for (let up = 1; up <= 8; up++) {
      hexOptions += '<optgroup label="上' + X.GUA[up].name + '（' + X.GUA[up].image + '）">';
      for (let low = 1; low <= 8; low++) {
        hexOptions += '<option value="' + up + '-' + low + '">' + X.HEX_NAMES[up][low] + '（上' + X.GUA[up].name + '下' + X.GUA[low].name + '）</option>';
      }
      hexOptions += '</optgroup>';
    }
    $('#gua-pick').innerHTML =
      '<label class="field"><span class="field-label">六十四卦</span><select id="hex-select" name="hex">' + hexOptions + '</select></label>' +
      group('上卦', 'upper', guaOptions, null) +
      group('下卦', 'lower', guaOptions, null) +
      group('动爻（不知道就选「不定」）', 'moving', movingOptions, '');
  }

  // ---------- 记实情的表单 ----------

  function choices(type, name, options, selected) {
    return options
      .map((opt) => {
        const on = Array.isArray(selected) ? selected.includes(opt.key) : selected === opt.key;
        return '<label><input type="' + type + '" name="' + name + '" value="' + esc(opt.key) + '"' + (on ? ' checked' : '') + '><span>' + esc(opt.label) + '</span></label>';
      })
      .join('');
  }

  // key 是记录的 id，或 'baseline'。opts.voidable：可作废；opts.cancel：可取消修改。
  function obsFormHTML(key, observed, opts) {
    const o = observed || { colors: [], tags: [] };
    const bands = X.BANDS.map((lo) => ({ key: String(lo), label: bandText(lo) }));
    const extra =
      (opts && opts.voidable ? '<button type="button" class="btn" data-void="' + esc(key) + '">没等到人，作废</button>' : '') +
      (opts && opts.cancel ? '<button type="button" class="btn" data-cancel-edit>取消</button>' : '');
    return (
      '<form class="obs" data-obs="' + esc(key) + '" autocomplete="off">' +
      '<fieldset><legend>性别</legend><div class="chips">' +
      choices('radio', 'sex', [{ key: '男', label: '男' }, { key: '女', label: '女' }], o.sex) +
      '</div></fieldset>' +
      '<fieldset><legend>看起来多大（填岁数，或者只选年龄段）</legend><div class="row">' +
      '<label class="field age"><input type="number" name="age" min="0" max="120" inputmode="numeric" placeholder="岁数" aria-label="看起来的岁数" value="' + (o.age != null ? o.age : '') + '"></label>' +
      '<div class="chips">' + choices('radio', 'band', bands, o.band != null ? String(o.band) : null) + '</div>' +
      '</div></fieldset>' +
      '<fieldset><legend>衣服和随身物品的颜色（可多选，土黄算黄）</legend><div class="chips">' +
      choices('checkbox', 'colors', X.OBSERVABLE.colors, o.colors) +
      '</div></fieldset>' +
      '<fieldset><legend>特征（可多选）</legend><div class="chips">' +
      choices('checkbox', 'tags', X.OBSERVABLE.tags, o.tags) +
      '</div></fieldset>' +
      '<label class="field"><span class="field-label">备注（选填）</span><input name="note" maxlength="500" value="' + esc(o.note || '') + '"></label>' +
      '<p class="form-error" role="alert" hidden></p>' +
      '<div class="row end">' + extra + '<button type="submit" class="btn primary">保存实情</button></div>' +
      '</form>'
    );
  }

  function readObs(form) {
    const fd = new FormData(form);
    const ageRaw = String(fd.get('age') || '').trim();
    const band = fd.get('band');
    return {
      sex: fd.get('sex') || null,
      age: ageRaw === '' ? null : Number(ageRaw),
      band: band == null ? null : Number(band),
      colors: fd.getAll('colors'),
      tags: fd.getAll('tags'),
      note: String(fd.get('note') || ''),
    };
  }

  // 岁数和年龄段保持一致：填岁数会自动选中年龄段；另选一段则清掉对不上的岁数。
  function syncAge(target) {
    const form = target.closest('form.obs');
    if (!form) return;
    const ageInput = form.elements.age;
    if (target.name === 'age') {
      const band = ageInput.value.trim() === '' ? null : X.bandOf(Number(ageInput.value));
      $$('input[name="band"]', form).forEach((r) => (r.checked = band !== null && Number(r.value) === band));
    } else if (target.name === 'band' && ageInput.value.trim() !== '') {
      if (X.bandOf(Number(ageInput.value)) !== Number(target.value)) ageInput.value = '';
    }
  }

  // ---------- 待观察 ----------

  function pendingCardHTML(r) {
    const p = r.prediction;
    const meta = [inputText(p), r.place, '锁定于 ' + timeText(r.lockedAt)].filter(Boolean).join(' · ');
    return (
      '<article class="rec" data-id="' + r.id + '">' +
      '<header class="rec-head"><strong>' + esc(p.name) + '</strong><span class="meta">' + esc(meta) + '</span></header>' +
      '<p><span class="label said">断</span>' + esc(predictionLine(p)) + '</p>' +
      '<p class="watch">请记下<b>' + esc(whoText(p)) + '</b>的实情。</p>' +
      obsFormHTML(r.id, null, { voidable: true }) +
      '</article>'
    );
  }

  function updatePendingCount() {
    const n = pendingList.children.length;
    $('#pending-count').textContent = n ? '（' + n + '）' : '';
    $('#pending-empty').hidden = n > 0;
  }

  function renderPending() {
    const pending = state.records.filter((r) => r.status === 'pending');
    pending.sort((a, b) => (a.lockedAt < b.lockedAt ? 1 : -1));
    pendingList.innerHTML = pending.map(pendingCardHTML).join('');
    updatePendingCount();
  }

  function renderBaselineForm() {
    $('#baseline-form').innerHTML = obsFormHTML('baseline', null, null);
  }

  function replaceRecord(record) {
    const i = state.records.findIndex((r) => r.id === record.id);
    if (i >= 0) state.records[i] = record;
    else state.records.push(record);
  }

  // ---------- 打分结果 ----------

  function resChip(label, value, yes, no) {
    const cls = value === null ? 'na' : value ? 'hit' : 'miss';
    const word = value === null ? '未记' : value ? yes : no;
    return '<span class="res ' + cls + '">' + esc(label) + ' ' + word + '</span>';
  }

  // 没勾任何颜色的记录，颜色不算命中也不算落空。
  function featureSeen(feature, observed, scored) {
    if (feature.kind === 'color' && !observed.colors.length) return null;
    return scored.features[feature.key];
  }

  function resultsHTML(p, o) {
    const s = X.score(p, o);
    const chips = [
      resChip('性别', s.sex, '中', '不中'),
      resChip('年龄段', s.band, '中', '不中'),
      resChip('年龄细档', s.near, '中', '不中'),
    ];
    p.features.forEach((f) => chips.push(resChip(f.label, featureSeen(f, o, s), '有', '没有')));
    return '<div class="results">' + chips.join('') + '</div>';
  }

  function resultToast(record) {
    const s = X.score(record.prediction, record.observed);
    const word = (v) => (v === null ? '未记' : v ? '中' : '不中');
    return '已保存。性别' + word(s.sex) + '，年龄段' + word(s.band) + '。';
  }

  // ---------- 记录页 ----------

  function recordHTML(r) {
    const when = timeText(r.lockedAt);
    if (r.type === 'baseline') {
      const meta = [r.place, when].filter(Boolean).join(' · ');
      return (
        '<article class="rec" data-id="' + r.id + '">' +
        '<header class="rec-head"><strong>对照</strong><span class="meta">' + esc(meta) + '</span>' +
        '<button type="button" class="btn small" data-edit="' + r.id + '">修改</button></header>' +
        '<div class="rec-body"><p><span class="label">实</span>' + esc(observedText(r.observed)) + '</p></div></article>'
      );
    }
    const p = r.prediction;
    const meta = [inputText(p), r.place, when].filter(Boolean).join(' · ');
    const said = '<p><span class="label said">断</span>' + esc(predictionLine(p)) + '</p>';
    let body;
    let edit = '';
    if (r.status === 'void') {
      body = said + '<p><span class="label">作废</span>' + esc(r.voidReason || '没有写原因') + '</p>';
    } else {
      body = said + '<p><span class="label">实</span>' + esc(observedText(r.observed)) + '</p>' + resultsHTML(p, r.observed);
      edit = '<button type="button" class="btn small" data-edit="' + r.id + '">修改实情</button>';
    }
    return (
      '<article class="rec" data-id="' + r.id + '">' +
      '<header class="rec-head"><strong>' + esc(p.name) + '</strong><span class="meta">' + esc(meta) + '</span>' + edit + '</header>' +
      '<div class="rec-body">' + body + '</div></article>'
    );
  }

  function historyHTML(c) {
    const p = X.predict(c.mode, c.raw, c.ask);
    const o = normObserved(c.observed);
    const shape = '上' + X.GUA[p.upper].name + '下' + X.GUA[p.lower].name;
    const mismatch =
      shape !== c.reported
        ? '<p class="watch">老师报的是' + esc(c.reported) + '，按公式是' + shape + '。取人不受影响。</p>'
        : '';
    return (
      '<article class="rec">' +
      '<header class="rec-head"><strong>第 ' + c.no + ' 例 · ' + esc(p.name) + '</strong><span class="meta">' + esc(inputText(p)) + '</span></header>' +
      '<p><span class="label said">老师断</span>' + esc(c.said) + '</p>' +
      '<p><span class="label">工具断</span>' + esc(predictionLine(p)) + '</p>' +
      '<p><span class="label">实</span>' + esc(c.fact) + '</p>' +
      mismatch + resultsHTML(p, o) +
      '</article>'
    );
  }

  function renderLog() {
    const shown = state.records.filter((r) => r.status !== 'pending');
    shown.sort((a, b) => (a.lockedAt < b.lockedAt ? 1 : -1));
    const pendingCount = state.records.length - shown.length;
    const list = shown.length
      ? shown.map(recordHTML).join('')
      : '<p class="empty">还没有记录。锁定一条断语并记下实情后，会出现在这里。</p>';
    const pendingNote = pendingCount
      ? '<p class="hint block">另有 ' + pendingCount + ' 条断语待观察，在「起卦」页里记实情。</p>'
      : '';
    $('#tab-log').innerHTML =
      dataCardHTML() +
      '<section class="card"><h2>记录 <span class="count">（' + shown.length + '）</span></h2>' + pendingNote + list + '</section>' +
      '<details class="card"><summary>历史案例（老师讲过的 ' + HISTORY.length + ' 例）</summary>' +
      '<p class="hint block">这些是事后整理的案例，只用来对照规则，不算进统计。第 15 例剥卦不取时间，是直接给的卦，没有动爻。</p>' +
      HISTORY.map(historyHTML).join('') +
      '</details>';
  }

  // ---------- 统计页 ----------

  function tally(values) {
    const scored = values.filter((v) => v !== null);
    return { hit: scored.filter(Boolean).length, n: scored.length };
  }

  function fracText(t) {
    return t.n ? t.hit + ' / ' + t.n + '（' + Math.round((t.hit / t.n) * 100) + '%）' : '还没有';
  }

  function gatherRows() {
    const rows = state.records
      .filter((r) => r.type === 'predict' && r.status === 'done')
      .map((r) => ({ p: r.prediction, o: r.observed, s: X.score(r.prediction, r.observed) }));
    if (state.includeHistory) {
      HISTORY.forEach((c) => {
        const p = X.predict(c.mode, c.raw, c.ask);
        const o = normObserved(c.observed);
        rows.push({ p, o, s: X.score(p, o) });
      });
    }
    return rows;
  }

  // 对照组期望：不起卦、只按这个地方的基准比例去猜，平均能中多少。
  // pool 是能用来比的对照记录；matches(对照实情, 断语) 判断这条对照是否符合断语。
  function expected(rows, pool, matches) {
    if (!rows.length || !pool.length) return null;
    const shares = rows.map((r) => pool.filter((o) => matches(o, r.p)).length / pool.length);
    return Math.round((shares.reduce((a, b) => a + b, 0) / shares.length) * 100) + '%';
  }

  function renderStats() {
    const predicts = state.records.filter((r) => r.type === 'predict');
    const count = (status) => predicts.filter((r) => r.status === status).length;
    const base = state.records.filter((r) => r.type === 'baseline').map((r) => r.observed);
    const rows = gatherRows();
    const obsBand = (o) => (o.band != null ? o.band : X.bandOf(o.age));

    const tiles =
      '<div class="tiles">' +
      '<div class="tile"><b>' + count('done') + '</b><span>已核对的断语</span></div>' +
      '<div class="tile"><b>' + count('pending') + '</b><span>待观察</span></div>' +
      '<div class="tile"><b>' + count('void') + '</b><span>作废</span></div>' +
      '<div class="tile"><b>' + base.length + '</b><span>对照记录</span></div>' +
      '</div>';

    const toggle =
      '<label class="check"><input type="checkbox" id="include-history"' + (state.includeHistory ? ' checked' : '') + '> 把 ' + HISTORY.length + ' 个历史案例也算进去</label>' +
      (state.includeHistory
        ? '<p class="hint block">历史案例是事后整理的，取人规则也是照着它们定的。算进去以后的命中率不能当作验证。</p>'
        : '');

    let body;
    if (!rows.length) {
      body = '<p class="empty">还没有核对过的断语。锁定一条断语并记下实情后，这里会出现命中率。</p>';
    } else {
      const small = rows.length < 20 ? '<p class="hint block">核对过的断语还不到 20 条，下面的百分比只能当参考。</p>' : '';
      const noBase = '还没有对照记录';

      // 命中率
      const sexRows = rows.filter((r) => r.s.sex !== null);
      const bandRows = rows.filter((r) => r.s.band !== null);
      const nearRows = rows.filter((r) => r.s.near !== null);
      const expSex = expected(sexRows, base, (o, p) => o.sex === p.person.sex);
      const expBand = expected(bandRows, base.filter((o) => obsBand(o) != null), (o, p) => obsBand(o) === p.age.bandLo);
      const expNear = expected(
        nearRows,
        base.filter((o) => o.age != null),
        (o, p) => o.age >= p.age.lo - 7 && (p.age.hi == null || o.age <= p.age.hi + 7)
      );
      const saidColors = (p) => p.features.filter((f) => f.kind === 'color').map((f) => f.key);
      const anyColor = (o, p) => saidColors(p).some((k) => o.colors.includes(k));
      const colorRows = rows
        .filter((r) => saidColors(r.p).length && r.o.colors.length)
        .map((r) => Object.assign({}, r, { s: Object.assign({}, r.s, { color: anyColor(r.o, r.p) }) }));
      const expColor = expected(colorRows, base.filter((o) => o.colors.length), anyColor);
      const hitRow = (name, desc, list, key, exp) =>
        '<tr><td>' + name + '<small>' + desc + '</small></td><td class="num">' + fracText(tally(list.map((r) => r.s[key]))) + '</td><td class="num">' + (exp || noBase) + '</td></tr>';
      const hitTable =
        '<h3>命中率</h3><div class="table-wrap"><table><thead><tr><th>项目</th><th>命中</th><th>对照组期望</th></tr></thead><tbody>' +
        hitRow('性别', '断的男女和实情一致', sexRows, 'sex', expSex) +
        hitRow('年龄段', '实情落在所取卦的 20 岁一段里', bandRows, 'band', expBand) +
        hitRow('年龄细档', '看起来的岁数在细档上下各放宽 7 岁之内', nearRows, 'near', expNear) +
        hitRow('颜色', '断的颜色里至少有一种出现', colorRows, 'color', expColor) +
        '</tbody></table></div>' +
        '<p class="hint block">对照组期望：不起卦，只按对照记录里的比例去猜，平均能中多少。命中率要明显高过它才说明断卦有用。</p>';

      // 按取人依据
      const basisRows = Object.keys(X.BASIS)
        .map((key) => {
          const group = rows.filter((r) => r.p.person.basis === key);
          if (!group.length) return '';
          return (
            '<tr><td>' + X.BASIS[key] + '</td><td class="num">' + group.length + '</td><td class="num">' +
            fracText(tally(group.map((r) => r.s.sex))) + '</td><td class="num">' +
            fracText(tally(group.map((r) => r.s.band))) + '</td></tr>'
          );
        })
        .join('');
      const basisTable =
        '<h3>按取人依据</h3><div class="table-wrap"><table><thead><tr><th>依据</th><th>条数</th><th>性别命中</th><th>年龄段命中</th></tr></thead><tbody>' +
        basisRows + '</tbody></table></div>';

      // 颜色和特征：卦里有这一卦时的出现率，对比卦里没有时
      const featureRows = X.FEATURES.map((f) => {
        const usable = (o) => f.kind !== 'color' || o.colors.length > 0;
        const has = (o) => (f.kind === 'color' ? o.colors : o.tags).includes(f.key);
        const inHex = (r) => r.p.features.some((x) => x.key === f.key);
        const pool = rows.filter((r) => usable(r.o));
        const withGua = pool.filter(inHex).map((r) => has(r.o));
        const without = pool.filter((r) => !inHex(r)).map((r) => has(r.o));
        const basePool = base.filter(usable).map(has);
        return (
          '<tr><td>' + esc(f.label) + '<small>' + esc(f.source) + '</small></td><td>' + f.gua.map((n) => X.GUA[n].name).join('、') + '</td>' +
          '<td class="num">' + fracText(tally(withGua)) + '</td><td class="num">' + fracText(tally(without)) + '</td>' +
          '<td class="num">' + (basePool.length ? fracText(tally(basePool)) : noBase) + '</td></tr>'
        );
      }).join('');
      const featureTable =
        '<h3>颜色和特征</h3><div class="table-wrap"><table><thead><tr><th>象</th><th>对应的卦</th><th>卦里有时出现</th><th>卦里没有时出现</th><th>对照组里出现</th></tr></thead><tbody>' +
        featureRows + '</tbody></table></div>' +
        '<p class="hint block">一个象如果真是卦带出来的，「卦里有时出现」应该明显高过另外两列。没勾任何颜色的记录不计入颜色统计。</p>';

      body = small + hitTable + basisTable + featureTable;
    }

    $('#tab-stats').innerHTML = '<section class="card"><h2>统计</h2>' + tiles + '<div class="row" style="margin-top:14px">' + toggle + '</div>' + body + '</section>';
  }

  // ---------- 事件 ----------

  function showTab(name) {
    ['cast', 'log', 'stats'].forEach((t) => ($('#tab-' + t).hidden = t !== name));
    $$('.tabs button').forEach((b) => {
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (name === 'log') renderLog();
    if (name === 'stats') renderStats();
    window.scrollTo(0, 0);
  }

  async function lockPrediction() {
    lockBtn.disabled = true;
    const mode = castForm.mode.value;
    try {
      const record = await store.lock({
        mode,
        raw: rawInput.value,
        gua: mode === 'gua' ? guaInput() : undefined,
        ask: castForm.ask.value,
        place: $('#place').value,
        colors: pickedColors(),
      });
      state.records.push(record);
      pendingList.insertAdjacentHTML('afterbegin', pendingCardHTML(record));
      updatePendingCount();
      if (mode === 'gua') renderGuaPick();
      else rawInput.value = '';
      renderPreview();
      toast('已锁定。现在去看' + whoText(record.prediction) + '。');
    } catch (err) {
      toast(err.message, true);
      lockBtn.disabled = false;
    }
  }

  async function saveObservation(form) {
    const key = form.dataset.obs;
    const observed = readObs(form);
    const error = $('.form-error', form);
    if (!observed.sex) {
      error.textContent = '请先选性别。';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    const submit = $('button[type="submit"]', form);
    submit.disabled = true;
    try {
      if (key === 'baseline') {
        const record = await store.baseline({ place: $('#baseline-place').value, observed });
        state.records.push(record);
        renderBaselineForm();
        toast('已记一条对照。');
        return;
      }
      const record = await store.observe(key, observed);
      replaceRecord(record);
      const pendingCard = form.closest('#pending-list .rec');
      if (pendingCard) {
        pendingCard.remove();
        updatePendingCount();
        toast(resultToast(record));
      } else {
        renderLog();
        toast('已更新实情。');
      }
    } catch (err) {
      toast(err.message, true);
      submit.disabled = false;
    }
  }

  // 作废要点两次：第一次只把按钮变成确认，几秒内不再点就恢复。
  async function voidPrediction(button) {
    if (!button.dataset.armed) {
      button.dataset.armed = '1';
      const text = button.textContent;
      button.textContent = '确定作废？再点一次';
      setTimeout(() => {
        delete button.dataset.armed;
        button.textContent = text;
      }, 4000);
      return;
    }
    const form = button.closest('form.obs');
    button.disabled = true;
    try {
      const record = await store.void(button.dataset.void, form.elements.note.value);
      replaceRecord(record);
      form.closest('.rec').remove();
      updatePendingCount();
      toast('已作废。这条断语留在记录里，不计入命中率。');
    } catch (err) {
      toast(err.message, true);
      button.disabled = false;
    }
  }

  // ---------- 导出和导入 ----------

  function lastExport() {
    try {
      return localStorage.getItem(EXPORT_KEY) || null;
    } catch (err) {
      return null;
    }
  }

  // 上次导出之后新增或改动过的记录条数。
  function unexportedCount() {
    const since = lastExport();
    if (!since) return state.records.length;
    const changed = (r) => [r.lockedAt, r.observedAt, r.updatedAt, r.voidedAt].some((t) => t && t > since);
    return state.records.filter(changed).length;
  }

  function dataCardHTML() {
    const where = ON_MAC
      ? '记录保存在这台 Mac 上的 data/records.json。手机上导出的记录可以从这里导入合并。'
      : '记录保存在这部手机的浏览器里，不会上传到任何地方。清除浏览器数据或删掉主屏幕图标会丢失记录，请定期导出，传到 Mac 上导入。';
    let status = '';
    if (!ON_MAC) {
      const since = lastExport();
      const n = unexportedCount();
      status =
        '<p class="hint block">' +
        (since ? '上次导出：' + esc(timeText(since)) + '。' : '还没导出过。') +
        (n ? '有 ' + n + ' 条记录还没导出。' : '所有记录都已导出。') +
        '</p>';
    }
    return (
      '<section class="card"><h2>数据</h2><p class="hint block">' + where + '</p>' + status +
      '<div class="row"><button type="button" class="btn" data-export>导出记录</button>' +
      '<button type="button" class="btn" data-import>导入记录</button>' +
      '<input type="file" id="import-file" accept=".json,application/json" hidden></div></section>'
    );
  }

  function exportFileName() {
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    return '先天易记录-' + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + '.json';
  }

  // 手机上优先用系统分享（可以存到“文件”或隔空投送到 Mac），不支持时直接下载。
  async function exportRecords() {
    const now = new Date().toISOString();
    const text = JSON.stringify(R.exportPayload(state.records, now), null, 2);
    const name = exportFileName();
    const file = typeof File === 'function' ? new File([text], name, { type: 'application/json' }) : null;
    let done = false;
    if (!ON_MAC && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        done = true;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    if (!done) {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    try {
      localStorage.setItem(EXPORT_KEY, now);
    } catch (err) {
      // 记不下导出时间不影响导出本身
    }
    toast('已导出 ' + state.records.length + ' 条记录。');
    renderLog();
  }

  async function importRecords(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (err) {
      toast('这个文件读不出来，请选先天易导出的 .json 文件。', true);
      return;
    }
    try {
      const result = await store.importData(data);
      state.records = await store.list();
      renderPending();
      renderLog();
      const parts = ['新增 ' + result.added + ' 条', '更新 ' + result.updated + ' 条', '已有 ' + result.unchanged + ' 条'];
      if (result.invalid) parts.push(result.invalid + ' 条格式不对，跳过');
      toast('导入完成：' + parts.join('，') + '。');
    } catch (err) {
      toast(err.message, true);
    }
  }

  function startEdit(id) {
    const record = state.records.find((r) => r.id === id);
    const card = $('#tab-log .rec[data-id="' + id + '"]');
    if (!record || !card) return;
    $('.rec-body', card).innerHTML = obsFormHTML(id, record.observed, { cancel: true });
    $('[data-edit]', card).hidden = true;
  }

  castForm.addEventListener('input', renderPreview);
  // 六十四卦下拉和上下卦单选互相带动。
  function syncHex(target) {
    const select = $('#hex-select');
    if (target === select) {
      if (!select.value) return;
      const [up, low] = select.value.split('-');
      castForm.querySelector('input[name="upper"][value="' + up + '"]').checked = true;
      castForm.querySelector('input[name="lower"][value="' + low + '"]').checked = true;
    } else if (target.name === 'upper' || target.name === 'lower') {
      const g = guaInput();
      select.value = g.upper && g.lower ? g.upper + '-' + g.lower : '';
    }
  }

  castForm.addEventListener('change', (e) => {
    syncHex(e.target);
    syncMode();
    renderPreview();
  });
  castForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!lockBtn.disabled) lockPrediction();
  });

  $('#now-btn').addEventListener('click', () => {
    const d = new Date();
    const hour = h24.checked ? d.getHours() : d.getHours() % 12 || 12;
    rawInput.value = hour + ':' + String(d.getMinutes()).padStart(2, '0');
    renderPreview();
  });

  h24.addEventListener('change', () => {
    try {
      localStorage.setItem(H24_KEY, h24.checked ? '1' : '');
    } catch (err) {
      // 存不了偏好不影响使用
    }
  });

  document.addEventListener('submit', (e) => {
    if (e.target.matches('form.obs')) {
      e.preventDefault();
      saveObservation(e.target);
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.name === 'age' || e.target.name === 'band') syncAge(e.target);
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'include-history') {
      state.includeHistory = e.target.checked;
      renderStats();
    }
    if (e.target.id === 'import-file' && e.target.files.length) {
      importRecords(e.target.files[0]);
      e.target.value = '';
    }
  });

  document.addEventListener('click', (e) => {
    const tab = e.target.closest('.tabs button');
    if (tab) return showTab(tab.dataset.tab);
    const voidBtn = e.target.closest('[data-void]');
    if (voidBtn) return voidPrediction(voidBtn);
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) return startEdit(editBtn.dataset.edit);
    if (e.target.closest('[data-cancel-edit]')) return renderLog();
    if (e.target.closest('[data-export]')) return exportRecords();
    if (e.target.closest('[data-import]')) return $('#import-file').click();
  });

  // ---------- 启动 ----------

  async function init() {
    try {
      h24.checked = localStorage.getItem(H24_KEY) === '1';
    } catch (err) {
      h24.checked = false;
    }
    renderGuaPick();
    syncMode();
    renderBaselineForm();
    try {
      state.records = await store.list();
    } catch (err) {
      const banner = $('#load-error');
      banner.hidden = false;
      banner.textContent =
        location.protocol === 'file:'
          ? '这个页面要通过本地服务打开。请双击项目里的「启动.command」，不要直接打开 index.html。'
          : '读不到记录：' + err.message;
    }
    renderPending();

    // 手机上请求浏览器不要自动清掉记录。
    if (!ON_MAC && navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
    // 缓存页面文件，之后没网也能打开。只有 HTTPS 或本机地址才能用。
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || ON_MAC)) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  init();
})();
