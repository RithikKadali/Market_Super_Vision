/**
 * Proxy server for fetching 52-week-high data from the official
 * NSE (nseindia.com) and BSE (bseindia.com) APIs.
 *
 * Both sites block direct browser calls (CORS + bot protection),
 * so the React client talks to this tiny Express proxy instead.
 */
const express = require('express');
const cors = require('cors');
const https = require('https');
const axios = require('axios').default;
const { CookieJar } = require('tough-cookie');
const { wrapper } = require('axios-cookiejar-support');

const PORT = process.env.PORT || 5174;
const app = express();
app.use(cors());

// BSE sometimes returns headers with stray whitespace which Node's strict
// HTTP parser rejects ("Parse Error: Unexpected whitespace after header value").
// A loose parser agent lets us read the response anyway.
const looseHttpsAgent = new https.Agent({
  insecureHTTPParser: true,
  keepAlive: true,
});

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  'sec-ch-ua':
    '"Chromium";v="124", "Google Chrome";v="124", "Not.A/Brand";v="99"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
};

// ---------------- NSE ----------------
const nseJar = new CookieJar();
const nseClient = wrapper(
  axios.create({
    jar: nseJar,
    withCredentials: true,
    timeout: 25000,
    headers: BROWSER_HEADERS,
  })
);

let nseLastWarmup = 0;
async function warmupNse(force = false) {
  if (!force && Date.now() - nseLastWarmup < 5 * 60 * 1000) return;
  const pages = [
    'https://www.nseindia.com/',
    'https://www.nseindia.com/market-data/live-equity-market',
    'https://www.nseindia.com/market-data/52-week-high-equity-market',
  ];
  for (const url of pages) {
    await nseClient.get(url, {
      headers: { ...BROWSER_HEADERS, Referer: 'https://www.nseindia.com/' },
    });
  }
  nseLastWarmup = Date.now();
}

app.get('/api/nse/52w-high', async (_req, res) => {
  try {
    await warmupNse();
    const { data } = await nseClient.get(
      'https://www.nseindia.com/api/live-analysis-data-52WeekHighStock',
      {
        headers: {
          ...BROWSER_HEADERS,
          Accept: 'application/json, text/plain, */*',
          'Sec-Fetch-Dest': 'empty',
          'Sec-Fetch-Mode': 'cors',
          'Sec-Fetch-Site': 'same-origin',
          'X-Requested-With': 'XMLHttpRequest',
          Referer:
            'https://www.nseindia.com/market-data/52-week-high-equity-market',
        },
      }
    );
    res.json({ source: 'NSE', fetchedAt: new Date().toISOString(), data });
  } catch (err) {
    nseLastWarmup = 0;
    const status = err.response?.status;
    console.error('[NSE] fetch failed:', status, err.message);
    res.status(502).json({
      source: 'NSE',
      error: 'Failed to fetch from NSE',
      detail: status ? `HTTP ${status}` : err.message,
    });
  }
});

// ---------------- BSE ----------------
// We bypass axios for BSE because some responses include malformed headers
// (whitespace after a header value) that Node's strict parser rejects.
// Using https.request with `insecureHTTPParser: true` per request handles it.
function bseGet(url, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error('Too many redirects'));
    const u = new URL(url);
    const req = https.request(
      {
        method: 'GET',
        hostname: u.hostname,
        path: u.pathname + u.search,
        port: 443,
        insecureHTTPParser: true,
        headers: {
          ...BROWSER_HEADERS,
          Accept: 'application/json, text/plain, */*',
          'Sec-Fetch-Dest': 'empty',
          'Sec-Fetch-Mode': 'cors',
          'Sec-Fetch-Site': 'same-site',
          Origin: 'https://www.bseindia.com',
          Referer: 'https://www.bseindia.com/',
        },
      },
      (resp) => {
        // Follow redirects manually
        if (
          resp.statusCode &&
          resp.statusCode >= 300 &&
          resp.statusCode < 400 &&
          resp.headers.location
        ) {
          const next = new URL(resp.headers.location, url).toString();
          resp.resume();
          return bseGet(next, depth + 1).then(resolve, reject);
        }
        const chunks = [];
        let stream = resp;
        const enc = String(resp.headers['content-encoding'] || '').toLowerCase();
        if (enc.includes('gzip')) {
          const zlib = require('zlib');
          stream = resp.pipe(zlib.createGunzip());
        } else if (enc.includes('deflate')) {
          const zlib = require('zlib');
          stream = resp.pipe(zlib.createInflate());
        } else if (enc.includes('br')) {
          const zlib = require('zlib');
          stream = resp.pipe(zlib.createBrotliDecompress());
        }
        stream.on('data', (c) => chunks.push(c));
        stream.on('end', () =>
          resolve({
            status: resp.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        );
        stream.on('error', reject);
      }
    );
    req.setTimeout(25000, () => req.destroy(new Error('BSE request timeout')));
    req.on('error', reject);
    req.end();
  });
}

app.get('/api/bse/52w-high', async (_req, res) => {
  try {
    const url =
      'https://api.bseindia.com/BseIndiaAPI/api/MktHighLowDataNew/w' +
      '?scripcode=&HLflag=H&Grpcode=&indexcode=&EQflag=1';
    const { status, body } = await bseGet(url);
    if (status < 200 || status >= 300) {
      throw new Error(`HTTP ${status}`);
    }
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      data = { raw: body.slice(0, 2000) };
    }
    res.json({ source: 'BSE', fetchedAt: new Date().toISOString(), data });
  } catch (err) {
    console.error('[BSE] fetch failed:', err.message);
    res.status(502).json({
      source: 'BSE',
      error: 'Failed to fetch from BSE',
      detail: err.message,
    });
  }
});

app.get('/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`[proxy] listening on http://localhost:${PORT}`);
});
