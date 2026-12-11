const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

// 每个测试用独立的临时记录文件，不碰 data/records.json。
async function withServer(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiantianyi-'));
  const dataFile = path.join(dir, 'records.json');
  const server = createServer(dataFile);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  try {
    await run({ call, base, dataFile });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('锁定断语、记实情，记录写进文件', async () => {
  await withServer(async ({ call, dataFile }) => {
    assert.deepEqual((await call('GET', '/api/records')).data, []);

    const locked = await call('POST', '/api/predictions', { mode: 'time', raw: '5:28', ask: 'next', place: '公交站' });
    assert.equal(locked.status, 201);
    assert.equal(locked.data.status, 'pending');
    assert.equal(locked.data.prediction.name, '地泽临');
    assert.equal(locked.data.prediction.person.name, '坤');
    assert.equal(locked.data.place, '公交站');

    const id = locked.data.id;
    const saved = await call('PUT', '/api/records/' + id + '/observation', {
      observed: { sex: '女', age: '66', colors: ['yellow', 'magenta'], tags: ['phone'], note: ' 白头发 ' },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.status, 'done');
    assert.deepEqual(saved.data.observed, {
      sex: '女', age: 66, band: 60, colors: ['yellow'], tags: ['phone'], note: '白头发',
    });

    const onDisk = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    assert.equal(onDisk.length, 1);
    assert.equal(onDisk[0].observed.age, 66);
    assert.equal(onDisk[0].prediction.name, '地泽临');
  });
});

test('断语锁定后不能改，补实情也改不了断语', async () => {
  await withServer(async ({ call }) => {
    const locked = await call('POST', '/api/predictions', { mode: 'number', raw: '973', ask: 'nth' });
    const before = JSON.stringify(locked.data.prediction);
    const saved = await call('PUT', '/api/records/' + locked.data.id + '/observation', {
      observed: { sex: '男', band: 60 },
      prediction: { name: '改过的卦' },
    });
    assert.equal(JSON.stringify(saved.data.prediction), before);
    assert.equal(saved.data.observed.band, 60);
    assert.equal(saved.data.observed.age, null);
  });
});

test('实情可以改，第一次核对的时间保留', async () => {
  await withServer(async ({ call }) => {
    const locked = await call('POST', '/api/predictions', { mode: 'time', raw: '2:34', ask: 'next' });
    const url = '/api/records/' + locked.data.id + '/observation';
    const first = await call('PUT', url, { observed: { sex: '女', age: 25 } });
    const second = await call('PUT', url, { observed: { sex: '女', age: 35 } });
    assert.equal(second.data.observed.age, 35);
    assert.equal(second.data.observedAt, first.data.observedAt);
    assert.ok(second.data.updatedAt);
  });
});

test('作废：只有待观察的断语可以作废，作废后留在记录里', async () => {
  await withServer(async ({ call }) => {
    const locked = await call('POST', '/api/predictions', { mode: 'time', raw: '4:16', ask: 'next' });
    const id = locked.data.id;
    const voided = await call('PUT', '/api/records/' + id + '/void', { reason: '等了很久没人出来' });
    assert.equal(voided.data.status, 'void');
    assert.equal(voided.data.voidReason, '等了很久没人出来');

    assert.equal((await call('PUT', '/api/records/' + id + '/void', {})).status, 409);
    assert.equal((await call('PUT', '/api/records/' + id + '/observation', { observed: { sex: '男' } })).status, 409);
    assert.equal((await call('GET', '/api/records')).data.length, 1);
  });
});

test('直接给卦可以锁定', async () => {
  await withServer(async ({ call }) => {
    const res = await call('POST', '/api/predictions', { mode: 'gua', gua: { upper: 7, lower: 8, moving: null }, ask: 'next' });
    assert.equal(res.status, 201);
    assert.equal(res.data.prediction.mode, 'gua');
    assert.equal(res.data.prediction.name, '山地剥');
    const bad = await call('POST', '/api/predictions', { mode: 'gua', gua: { upper: 7 }, ask: 'next' });
    assert.equal(bad.status, 400);
    assert.match(bad.data.error, /上卦和下卦/);
  });
});

test('导入手机上导出的记录', async () => {
  await withServer(async ({ call }) => {
    const R = require('../public/records.js');
    const phone = R.createPrediction({ mode: 'time', raw: '7:28', ask: 'next' }, '2026-12-12T01:00:00.000Z');
    R.observe([phone], phone.id, { sex: '女', age: 66 }, '2026-12-12T01:05:00.000Z');
    const file = R.exportPayload([phone], '2026-12-12T02:00:00.000Z');

    const first = await call('POST', '/api/import', file);
    assert.equal(first.status, 200);
    assert.deepEqual(first.data, { added: 1, updated: 0, unchanged: 0, invalid: 0 });
    const again = await call('POST', '/api/import', file);
    assert.deepEqual(again.data, { added: 0, updated: 0, unchanged: 1, invalid: 0 });

    const records = (await call('GET', '/api/records')).data;
    assert.equal(records.length, 1);
    assert.equal(records[0].observed.age, 66);

    assert.equal((await call('POST', '/api/import', { hello: 1 })).status, 400);
  });
});

test('对照记录', async () => {
  await withServer(async ({ call }) => {
    const res = await call('POST', '/api/baselines', { place: '小区门口', observed: { sex: '男', age: 40, colors: ['black'] } });
    assert.equal(res.status, 201);
    assert.equal(res.data.type, 'baseline');
    assert.equal(res.data.observed.band, 40);
    // 对照记录不是断语，不能作废
    assert.equal((await call('PUT', '/api/records/' + res.data.id + '/void', {})).status, 409);
  });
});

test('不合法的输入会被拒绝，并说明原因', async () => {
  await withServer(async ({ call }) => {
    const noDigits = await call('POST', '/api/predictions', { mode: 'time', raw: '0:00' });
    assert.equal(noDigits.status, 400);
    assert.match(noDigits.data.error, /0 不成卦/);

    const locked = await call('POST', '/api/predictions', { mode: 'time', raw: '5:28' });
    const url = '/api/records/' + locked.data.id + '/observation';
    assert.match((await call('PUT', url, { observed: {} })).data.error, /性别/);
    assert.match((await call('PUT', url, { observed: { sex: '女', age: 300 } })).data.error, /岁数/);
    assert.equal((await call('PUT', '/api/records/00000000-0000-0000-0000-000000000000/observation', { observed: { sex: '女' } })).status, 404);
    assert.equal((await call('GET', '/api/nothing')).status, 404);
    // 被拒绝的请求不会留下半条记录
    assert.equal((await call('GET', '/api/records')).data[0].status, 'pending');
  });
});

test('记录文件损坏时报错，不覆盖原文件', async () => {
  await withServer(async ({ call, dataFile }) => {
    fs.writeFileSync(dataFile, '{ 这不是 JSON');
    const res = await call('POST', '/api/predictions', { mode: 'time', raw: '5:28' });
    assert.equal(res.status, 500);
    assert.match(res.data.error, /读不出来/);
    assert.equal(fs.readFileSync(dataFile, 'utf8'), '{ 这不是 JSON');
  });
});

test('网页文件能取到，目录外的文件取不到', async () => {
  await withServer(async ({ base }) => {
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal((await fetch(base + '/engine.js')).status, 200);
    assert.equal((await fetch(base + '/%2e%2e/server.js')).status, 404);
    assert.equal((await fetch(base + '/..%2fpackage.json')).status, 404);
  });
});
