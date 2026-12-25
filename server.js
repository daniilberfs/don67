const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_FILE = path.join(__dirname, 'data.json');
const HTML_FILE = path.join(__dirname, 'index.html');

// Минимальная база — только для валидации логина.
// Весь контент хранится в index.html (DEFAULT_DATA) и попадает в data.json
// при первом сохранении из админки.
const INITIAL_DATA = {
  password: 'admin123',
  tabs: []
};

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.tabs)) {
        // Старая схема (без logoShort) с контентом — сбрасываем,
        // чтобы новый контент из index.html не блокировался старым data.json
        if (parsed.tabs.length > 0 && !parsed.logoShort) {
          console.log('[data.json] Обнаружена старая схема — сбрасываю.');
          try { fs.unlinkSync(DATA_FILE); } catch (_) {}
          return JSON.parse(JSON.stringify(INITIAL_DATA));
        }
        return parsed;
      }
    }
  } catch (e) {
    console.error('[data.json] Ошибка чтения:', e.message);
  }
  return JSON.parse(JSON.stringify(INITIAL_DATA));
}

function saveData(d) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2), 'utf8');
}

function stripPassword(d) {
  const copy = Object.assign({}, d);
  delete copy.password;
  return copy;
}

const server = http.createServer((req, res) => {
  let pathname = '/';
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    pathname = url.pathname;
  } catch (e) {
    res.writeHead(400); res.end('Bad URL'); return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Auth');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // ---- Health check ----
  if (req.method === 'GET' && pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, server: 'mpseek', time: Date.now() }));
    return;
  }

  // ---- Главная страница ----
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    try {
      const html = fs.readFileSync(HTML_FILE, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('index.html not found next to server.js');
    }
    return;
  }

  // ---- Получить данные (без пароля) ----
  if (req.method === 'GET' && pathname === '/api/data') {
    const d = loadData();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(stripPassword(d)));
    return;
  }

  // ---- Логин ----
  if (req.method === 'POST' && pathname === '/api/login') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { password } = JSON.parse(body);
        const d = loadData();
        if (password === d.password) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } else {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid password' }));
        }
      } catch (e) { res.writeHead(400); res.end('Bad request'); }
    });
    return;
  }

  // ---- Сохранить данные ----
  if (req.method === 'POST' && pathname === '/api/data') {
    const auth = req.headers['x-auth'];
    const d = loadData();
    if (auth !== d.password) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      return;
    }
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        if (!payload || !Array.isArray(payload.tabs)) {
          res.writeHead(400); res.end('Bad data'); return;
        }
        const newData = Object.assign({}, d, payload);
        if (!newData.password) newData.password = d.password;
        saveData(newData);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400); res.end('Bad request');
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 Not Found');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('\nПорт ' + PORT + ' уже занят. Остановите другой процесс или измените PORT.\n');
    process.exit(1);
  }
  console.error('Server error:', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('=================================================');
  console.log('  MPSeek server started');
  console.log('  Local:   http://localhost:' + PORT);
  console.log('  Listen:  http://' + HOST + ':' + PORT);
  console.log('  Password: admin123 (change in settings)');
  console.log('=================================================');
  console.log('');
});