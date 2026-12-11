// 先天易记录工具的本地服务：提供网页，并把记录存进 data/records.json。
// 不依赖任何第三方包，只在本机 127.0.0.1 上监听。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./public/records.js');

const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_DATA_FILE = path.join(__dirname, 'data', 'records.json');
const MAX_BODY = 64 * 1024;
const MAX_IMPORT = 10 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function createStore(dataFile) {
  function read() {
    if (!fs.existsSync(dataFile)) return [];
    const text = fs.readFileSync(dataFile, 'utf8');
    if (!text.trim()) return [];
    let data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      // 文件坏了就停下，不能用空数组覆盖掉已有的记录。
      throw httpError(500, '记录文件 ' + dataFile + ' 读不出来（不是合法的 JSON），请先检查这个文件。');
    }
    if (!Array.isArray(data)) throw httpError(500, '记录文件 ' + dataFile + ' 的内容不是记录列表。');
    return data;
  }

  // 先写临时文件再改名，写到一半断电也不会留下半截文件。
  function write(records) {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const tmp = dataFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(records, null, 2) + '\n');
    fs.renameSync(tmp, dataFile);
  }

  // 读出全部记录交给 change 修改，改完再写回。change 抛错时不写。
  function update(change) {
    const records = read();
    const result = change(records);
    write(records);
    return result;
  }

  return { read, write, update };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(httpError(413, '提交的内容太大。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        const data = JSON.parse(text);
        resolve(data && typeof data === 'object' ? data : {});
      } catch (err) {
        reject(httpError(400, '提交的内容不是合法的 JSON。'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': MIME['.json'],
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch (err) {
    throw httpError(400, '地址不合法。');
  }
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) throw httpError(404, '找不到这个页面。');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw httpError(404, '找不到这个页面。');
  const body = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function createServer(dataFile) {
  const store = createStore(dataFile || DEFAULT_DATA_FILE);

  async function handleApi(req, res, pathname) {
    const now = new Date().toISOString();

    if (req.method === 'GET' && pathname === '/api/records') {
      return sendJson(res, 200, store.read());
    }

    if (req.method === 'POST' && pathname === '/api/predictions') {
      const body = await readBody(req, MAX_BODY);
      const record = store.update((records) => {
        const r = R.createPrediction(body, now);
        records.push(r);
        return r;
      });
      return sendJson(res, 201, record);
    }

    if (req.method === 'POST' && pathname === '/api/baselines') {
      const body = await readBody(req, MAX_BODY);
      const record = store.update((records) => {
        const r = R.createBaseline(body, now);
        records.push(r);
        return r;
      });
      return sendJson(res, 201, record);
    }

    // 导入手机上导出的记录。
    if (req.method === 'POST' && pathname === '/api/import') {
      const body = await readBody(req, MAX_IMPORT);
      const result = R.mergeImport(store.read(), body);
      store.write(result.records);
      return sendJson(res, 200, {
        added: result.added,
        updated: result.updated,
        unchanged: result.unchanged,
        invalid: result.invalid,
      });
    }

    const match = pathname.match(/^\/api\/records\/([0-9a-f-]{36})\/(observation|void)$/);
    if (req.method === 'PUT' && match) {
      const body = await readBody(req, MAX_BODY);
      const record = store.update((records) =>
        match[2] === 'observation'
          ? R.observe(records, match[1], body.observed, now)
          : R.voidPrediction(records, match[1], body.reason, now)
      );
      return sendJson(res, 200, record);
    }

    throw httpError(404, '没有这个接口。');
  }

  return http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    Promise.resolve()
      .then(() => {
        if (pathname.startsWith('/api/')) return handleApi(req, res, pathname);
        if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, '不支持这个操作。');
        return serveStatic(req, res, pathname);
      })
      .catch((err) => {
        const status = err.status || 500;
        // 已知的错误已经把原因回给页面了，只有意料之外的错误才打印出来。
        if (!err.status) console.error(err);
        if (!res.headersSent) sendJson(res, status, { error: err.status ? err.message : '服务器出错。' });
        else res.end();
      });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8317;
  const dataFile = process.env.DATA_FILE || DEFAULT_DATA_FILE;
  const server = createServer(dataFile);
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error('端口 ' + port + ' 已被占用。工具可能已经在运行，直接打开 http://localhost:' + port + ' 即可。');
    } else {
      console.error(err);
    }
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('先天易记录工具已启动：http://localhost:' + port);
    console.log('记录保存在：' + dataFile);
    console.log('按 Ctrl+C 停止。');
  });
}

module.exports = { createServer };
