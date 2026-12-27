const express = require('express');
const axios = require('axios');
const { CookieJar } = require('tough-cookie');
const { wrapper } = require('axios-cookiejar-support');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());

const COOKIE_FILE = path.join(__dirname, 'cookies.json');
let jar = new CookieJar();

// 保存済みのCookieがあれば起動時に復元
if (fs.existsSync(COOKIE_FILE)) {
  try {
    const savedData = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf8'));
    jar = CookieJar.fromJSON(savedData);
  } catch (e) {
    console.error('Cookie読み込みエラー:', e);
  }
}

const client = wrapper(axios.create({
  jar,
  withCredentials: true,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  },
  validateStatus: () => true
}));

function saveCookies() {
  fs.writeFileSync(COOKIE_FILE, JSON.stringify(jar.toJSON(), null, 2), 'utf8');
}

// 1. 仮想ブラウザのHTML画面を配信
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// 2. プロキシ機能（YouTube等の通信を中継しCookieを自動維持）
app.get('/proxy', async (req, res) => {
  const targetUrl = req.query.url;
  if (!targetUrl) return res.status(400).send('URLが指定されていません');

  try {
    const response = await client.get(targetUrl, { responseType: 'arraybuffer' });
    saveCookies();

    const excludedHeaders = [
      'content-encoding', 'content-length', 'transfer-encoding',
      'connection', 'x-frame-options', 'content-security-policy'
    ];

    Object.entries(response.headers).forEach(([key, value]) => {
      if (!excludedHeaders.includes(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });

    res.status(response.status).send(response.data);
  } catch (err) {
    res.status(500).send(`Proxy Error: ${err.message}`);
  }
});

// 3. Cookie Vault用 API（JSON書き出し・読み込み・削除）
app.get('/api/cookies', (req, res) => {
  res.json(jar.toJSON());
});

app.post('/api/cookies', (req, res) => {
  try {
    jar = CookieJar.fromJSON(req.body);
    client.defaults.jar = jar;
    saveCookies();
    res.json({ status: 'loaded' });
  } catch (e) {
    res.status(400).json({ error: '不正なJSON形式です' });
  }
});

app.delete('/api/cookies', (req, res) => {
  jar = new CookieJar();
  client.defaults.jar = jar;
  if (fs.existsSync(COOKIE_FILE)) fs.unlinkSync(COOKIE_FILE);
  res.json({ status: 'cleared' });
});

const port = process.env.SERVER_PORT || process.env.PORT || 8080;
app.listen(port, '0.0.0.0', () => {
  console.log(`Virtual Browser Server running on port ${port}`);
});
