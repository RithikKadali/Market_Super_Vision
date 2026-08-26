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
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { CookieJar } = require('tough-cookie');
const { wrapper } = require('axios-cookiejar-support');

const PORT = process.env.PORT || 5174;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const app = express();
app.use(cors());

const cheerio = require('cheerio');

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

// ---------------- NSE IPO ----------------
// (Legacy NSE IPO endpoint replaced by Zerodha scraper below.)

app.get('/api/ipo/:kind', async (req, res) => {
  const kind = req.params.kind === 'sme' ? 'sme' : 'mainboard';
  try {
    const [data, gmpMap, subMap] = await Promise.all([
      fetchZerodhaIpos(),
      fetchGmpMap(),
      fetchSubscriptionMap(),
    ]);

    const matchKind = (row) =>
      kind === 'sme' ? row.ipoType === 'SME' : row.ipoType !== 'SME';

    const enrich = (rows) => attachSubscription(attachGmp(rows.filter(matchKind), gmpMap), subMap);

    res.json({
      source: 'Zerodha + ipowatch.in (GMP) + chittorgarh (QIB)',
      kind,
      fetchedAt: new Date().toISOString(),
      current: enrich(data.live),
      upcoming: enrich(data.upcoming),
      closed: enrich(data.closed),
    });
  } catch (err) {
    console.error(`[IPO/${kind}] fetch failed:`, err.message);
    res.status(502).json({
      source: 'Zerodha',
      kind,
      error: 'Failed to fetch IPO data',
      detail: err.message,
    });
  }
});

// ---------------- Zerodha IPO scraper ----------------
let zerodhaCache = { at: 0, html: '' };

async function fetchZerodhaHtml() {
  // Cache the HTML for 5 minutes — the page is heavy and changes infrequently.
  if (Date.now() - zerodhaCache.at < 5 * 60 * 1000 && zerodhaCache.html) {
    return zerodhaCache.html;
  }
  const { data } = await axios.get('https://zerodha.com/ipo/', {
    timeout: 25000,
    headers: BROWSER_HEADERS,
  });
  zerodhaCache = { at: Date.now(), html: data };
  return data;
}

function parseZerodhaSection($, sectionId) {
  const rows = [];
  $(`#${sectionId} table tbody tr`).each((_, tr) => {
    const $tr = $(tr);
    const $tds = $tr.find('td');
    if ($tds.length < 5) return;

    const $name = $tds.eq(1);
    const symbol = $name.find('.ipo-symbol').clone().children().remove().end().text().trim();
    const ipoType = $name.find('.ipo-type').text().trim() || 'Mainboard';
    const companyName = $name.find('.ipo-name').text().trim();
    const link = $name.find('a').attr('href') || '';

    const logo = $tds.eq(0).find('img').attr('src') || '';

    // The Stock/IPO-date cell contains an ISO date in a hidden span; keep it
    // for sorting and also show the human range Zerodha renders.
    const $dateCell = $tds.eq(2);
    const isoOpen = $dateCell.find('.hidden').text().trim();
    const ipoDateRange = $dateCell.clone().children('.hidden').remove().end().text().trim().replace(/\s+/g, ' ');

    const listingDate = $tds.eq(3).text().trim().replace(/\s+/g, ' ');
    const priceRange = $tds.eq(4).text().trim().replace(/\s+/g, ' ');

    rows.push({
      symbol,
      companyName,
      ipoType,
      ipoDate: ipoDateRange,
      isoOpen,
      listingDate,
      priceRange,
      url: link ? new URL(link, 'https://zerodha.com').toString() : '',
      logo,
    });
  });
  return rows;
}

async function fetchZerodhaIpos() {
  const html = await fetchZerodhaHtml();
  const $ = cheerio.load(html);
  return {
    live: parseZerodhaSection($, 'live-ipo'),
    upcoming: parseZerodhaSection($, 'upcoming-ipo'),
    closed: parseZerodhaSection($, 'closed-ipo'),
  };
}

// ---------------- GMP (ipowatch.in) ----------------
let gmpCache = { at: 0, map: new Map() };

function gmpKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(ipo|limited|ltd|industries|india|services|technologies|technology|company|co)\b/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

async function fetchGmpMap() {
  if (Date.now() - gmpCache.at < 5 * 60 * 1000 && gmpCache.map.size) {
    return gmpCache.map;
  }
  const map = new Map();
  try {
    const { data: html } = await axios.get(
      'https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/',
      { timeout: 25000, headers: BROWSER_HEADERS }
    );
    const $ = cheerio.load(html);
    $('table').first().find('tbody tr').each((i, tr) => {
      if (i === 0) return; // header row
      const $tds = $(tr).find('td');
      if ($tds.length < 3) return;
      const name = $tds.eq(0).text().trim();
      const gmp = $tds.eq(1).text().trim();
      if (!name) return;
      map.set(gmpKey(name), gmp);
    });
    gmpCache = { at: Date.now(), map };
  } catch (e) {
    console.error('[GMP] fetch failed:', e.message);
  }
  return map;
}

function attachGmp(rows, gmpMap) {
  return rows.map((r) => {
    const candidates = [r.companyName, r.symbol].filter(Boolean);
    let gmp = '';
    for (const c of candidates) {
      const v = gmpMap.get(gmpKey(c));
      if (v) {
        gmp = v;
        break;
      }
    }
    return { ...r, gmp };
  });
}

// ---------------- Subscription / QIB (chittorgarh) ----------------
let subCache = { at: 0, map: new Map() };

async function fetchSubscriptionMap() {
  if (Date.now() - subCache.at < 60 * 1000 && subCache.map.size) {
    return subCache.map;
  }
  const map = new Map();
  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  // Cycle through the last two FYs so we cover Jan–Mar of the calendar year.
  const fys = [`${year - 1}-${String(year).slice(-2)}`, `${year}-${String(year + 1).slice(-2)}`];

  for (const param of ['mainboard', 'sme']) {
    for (const fy of fys) {
      const url = `https://webnodejs.chittorgarh.com/cloud/report/data-read/21/1/${month}/${year}/${fy}/0/${param}/0`;
      try {
        const { data } = await axios.get(url, {
          timeout: 25000,
          headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
        });
        if (data?.msg !== 1 || !Array.isArray(data.reportTableData)) continue;
        for (const row of data.reportTableData) {
          const symbol = String(row['~nse_symbol'] || '').trim();
          // Strip span badges (e.g. <span>O</span> for "Open") and other HTML to
          // get a clean company name suitable for fuzzy matching.
          const company = String(row.Company || '')
            .replace(/<span[\s\S]*?<\/span>/gi, '')
            .replace(/<[^>]+>/g, '')
            .replace(/\s+/g, ' ')
            .trim();
          const entry = {
            qib: row['QIB (x)'],
            nii: row['NII (x)'],
            retail: row['Retail (x)'],
            total: row['Total (x)'],
            asOf: row['Subscription as on'] || '',
          };
          if (symbol) map.set(gmpKey(symbol), entry);
          if (company) map.set(gmpKey(company), entry);
        }
      } catch (e) {
        console.error(`[sub ${param}/${fy}] fetch failed:`, e.message);
      }
    }
  }
  subCache = { at: Date.now(), map };
  return map;
}

function formatX(v) {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(v);
  if (!isFinite(n)) return String(v);
  return `${n}x`;
}

function attachSubscription(rows, subMap) {
  return rows.map((r) => {
    const candidates = [r.symbol, r.companyName].filter(Boolean);
    let entry = null;
    for (const c of candidates) {
      const v = subMap.get(gmpKey(c));
      if (v) {
        entry = v;
        break;
      }
    }
    return {
      ...r,
      qib: entry ? formatX(entry.qib) : '',
      nii: entry ? formatX(entry.nii) : '',
      retail: entry ? formatX(entry.retail) : '',
      totalSub: entry ? formatX(entry.total) : '',
      subAsOf: entry?.asOf || '',
    };
  });
}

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

// ---------------- Precious Metals (gold) ----------------
let goldCache = { at: 0, data: null };
let silverCache = { at: 0, data: null };

async function fetchGoldRates() {
  if (Date.now() - goldCache.at < 10 * 60 * 1000 && goldCache.data) {
    return goldCache.data;
  }
  const url = 'https://groww.in/gold-rates';
  const { data: html } = await axios.get(url, {
    timeout: 25000,
    headers: BROWSER_HEADERS,
  });

  function pick(karat) {
    // Anchor on e.g. ">24K<!-- --> Gold</span>" then grab the next ₹ number.
    const re = new RegExp(
      `>${karat}<!--[^]*?\\u20B9</span><span[^>]*>([\\d,]+(?:\\.\\d+)?)`,
      'i'
    );
    const m = html.match(re);
    if (!m) return null;
    const per10g = Number(m[1].replace(/,/g, ''));
    if (!isFinite(per10g)) return null;
    return { per10g, perGram: +(per10g / 10).toFixed(2) };
  }

  function pickChange(karat) {
    const re = new RegExp(
      `>${karat}<!--[^]*?contentAccent[^>]*><span>([+\\-\\d,.]+)</span><span>\\(<!-- -->([\\d.]+)%`,
      'i'
    );
    const m = html.match(re);
    if (!m) return {};
    return {
      change: Number(m[1].replace(/,/g, '')),
      changePct: Number(m[2]),
    };
  }

  function pickAsOf() {
    const m = html.match(/contentSecondary bodyBase">([^<]+)<\/div>/);
    return m ? m[1].replace(/&#x27;/g, "'").trim() : '';
  }

  const out = {
    source: 'groww.in',
    fetchedAt: new Date().toISOString(),
    asOf: pickAsOf(),
    '24K': { ...pick('24K'), ...pickChange('24K') },
    '22K': { ...pick('22K'), ...pickChange('22K') },
    '18K': { ...pick('18K'), ...pickChange('18K') },
  };
  goldCache = { at: Date.now(), data: out };
  return out;
}

async function fetchSilverRates() {
  if (Date.now() - silverCache.at < 10 * 60 * 1000 && silverCache.data) {
    return silverCache.data;
  }
  const url = 'https://groww.in/silver-rates';
  const { data: html } = await axios.get(url, {
    timeout: 25000,
    headers: BROWSER_HEADERS,
  });

  // Each row format: "<td>1 Gram</td><td>₹246.60</td>...+6.95...(2.90%)...₹239.65"
  function pickRow(label) {
    const re = new RegExp(
      `${label.replace(/ /g, '\\s')}[^]*?\\u20B9([\\d,]+(?:\\.\\d+)?)[^]*?([+\\-][\\d,]+(?:\\.\\d+)?)[^]*?\\(<!-- -->?\\s*([\\d.]+)%`,
      'i'
    );
    const m = html.match(re);
    if (!m) {
      // Fallback without the change/% block.
      const re2 = new RegExp(
        `${label.replace(/ /g, '\\s')}[^]*?\\u20B9([\\d,]+(?:\\.\\d+)?)`,
        'i'
      );
      const m2 = html.match(re2);
      if (!m2) return null;
      return { price: Number(m2[1].replace(/,/g, '')) };
    }
    return {
      price: Number(m[1].replace(/,/g, '')),
      change: Number(m[2].replace(/,/g, '')),
      changePct: Number(m[3]),
    };
  }

  const perGram = pickRow('1 Gram');
  const perKg = pickRow('1 Kg');

  const out = {
    source: 'groww.in',
    fetchedAt: new Date().toISOString(),
    perGram: perGram || null,
    perKg: perKg || null,
  };
  silverCache = { at: Date.now(), data: out };
  return out;
}

// Yahoo Finance history proxy for a gold ETF chart.
app.get('/api/gold-history', async (req, res) => {
  const range = String(req.query.range || '6mo');
  const interval = String(req.query.interval || '1d');
  const symbol = String(req.query.symbol || 'GOLDBEES.NS');
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
    const { data } = await axios.get(url, {
      timeout: 25000,
      headers: BROWSER_HEADERS,
    });
    const r = data?.chart?.result?.[0];
    if (!r) throw new Error('No chart data');
    const ts = r.timestamp || [];
    const closes = r.indicators?.quote?.[0]?.close || [];
    const points = ts
      .map((t, i) => ({ t: t * 1000, c: closes[i] }))
      .filter((p) => p.c !== null && p.c !== undefined && isFinite(p.c));
    res.json({
      symbol: r.meta?.symbol || symbol,
      currency: r.meta?.currency || 'INR',
      range,
      interval,
      regularPrice: r.meta?.regularMarketPrice ?? null,
      points,
    });
  } catch (err) {
    console.error('[gold-history] fetch failed:', err.message);
    res.status(502).json({ error: 'Failed to fetch gold history', detail: err.message });
  }
});

// Yahoo Finance history proxy for a silver ETF chart.
app.get('/api/silver-history', async (req, res) => {
  const range = String(req.query.range || '6mo');
  const interval = String(req.query.interval || '1d');
  const symbol = String(req.query.symbol || 'SILVERBEES.NS');
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
    const { data } = await axios.get(url, {
      timeout: 25000,
      headers: BROWSER_HEADERS,
    });
    const r = data?.chart?.result?.[0];
    if (!r) throw new Error('No chart data');
    const ts = r.timestamp || [];
    const closes = r.indicators?.quote?.[0]?.close || [];
    const points = ts
      .map((t, i) => ({ t: t * 1000, c: closes[i] }))
      .filter((p) => p.c !== null && p.c !== undefined && isFinite(p.c));
    res.json({
      symbol: r.meta?.symbol || symbol,
      currency: r.meta?.currency || 'INR',
      range,
      interval,
      regularPrice: r.meta?.regularMarketPrice ?? null,
      points,
    });
  } catch (err) {
    console.error('[silver-history] fetch failed:', err.message);
    res.status(502).json({ error: 'Failed to fetch silver history', detail: err.message });
  }
});

// ---------------- Buyback / Rights (chittorgarh) ----------------
let buybackCache = { at: 0, data: null };
let rightsCache = { at: 0, data: null };

async function fetchChittorgarhReport(reportId) {
  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const fys = [
    `${year - 1}-${String(year).slice(-2)}`,
    `${year}-${String(year + 1).slice(-2)}`,
  ];
  const rows = [];
  const seen = new Set();
  for (const fy of fys) {
    const url = `https://webnodejs.chittorgarh.com/cloud/report/data-read/${reportId}/1/${month}/${year}/${fy}/0/0/0`;
    try {
      const { data } = await axios.get(url, {
        timeout: 25000,
        headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
      });
      if (data?.msg !== 1 || !Array.isArray(data.reportTableData)) continue;
      for (const r of data.reportTableData) {
        const id = r['~id'];
        if (id != null && seen.has(id)) continue;
        if (id != null) seen.add(id);
        rows.push(r);
      }
    } catch (e) {
      console.error(`[chittorgarh ${reportId}/${fy}] fetch failed:`, e.message);
    }
  }
  return rows;
}

app.get('/api/buyback', async (_req, res) => {
  try {
    if (Date.now() - buybackCache.at < 10 * 60 * 1000 && buybackCache.data) {
      return res.json(buybackCache.data);
    }
    const rows = await fetchChittorgarhReport(80);
    const items = rows.map((r) => ({
      id: r['~id'],
      company: r['Company Name'],
      slug: r['~URLRewrite_Folder_Name'] || '',
      url: r['~URLRewrite_Folder_Name']
        ? `https://www.chittorgarh.com/ipo/${r['~URLRewrite_Folder_Name']}/${r['~id']}/`
        : '',
      logo: r['~compare_image'] || '',
      recordDate: r['Record Date'] || '',
      openDate: r['Issue Open'] || '',
      closeDate: r['Issue Close'] || '',
      type: r['Buyback Type'] || '',
      buybackPrice: r['BuyBack price (Rs. Per Share)'],
      marketPrice: r['Current Market Price (Rs. Per Share)'],
      sizeShares: r['Issue Size - Shares (Rs. Cr.)'],
      sizeAmount: r['Issue Size - Amount (Rs. Cr.)'],
    }));
    const out = {
      source: 'chittorgarh.com',
      fetchedAt: new Date().toISOString(),
      count: items.length,
      items,
    };
    buybackCache = { at: Date.now(), data: out };
    res.json(out);
  } catch (err) {
    console.error('[buyback] fetch failed:', err.message);
    res.status(502).json({ error: 'Failed to fetch buyback data', detail: err.message });
  }
});

app.get('/api/rights-issue', async (_req, res) => {
  try {
    if (Date.now() - rightsCache.at < 10 * 60 * 1000 && rightsCache.data) {
      return res.json(rightsCache.data);
    }
    const rows = await fetchChittorgarhReport(75);
    const items = rows.map((r) => ({
      id: r['~id'],
      company: r['Company Name'],
      slug: r['~URLRewrite_Folder_Name'] || '',
      url: r['~URLRewrite_Folder_Name']
        ? `https://www.chittorgarh.com/ipo/${r['~URLRewrite_Folder_Name']}/${r['~id']}/`
        : '',
      logo: r['~compare_image'] || '',
      recordDate: r['Record Date'] || '',
      openDate: r['Issue Open'] || '',
      closeDate: r['Issue Close'] || '',
      renunciationDate: r['Renunciation of Rights Entitlements'] || '',
      ratio: r['Rights Issue Ratio'] || '',
      issuePrice: r['Issue price (Rs. Per Share)'],
      marketPrice: r['CMP of Share'],
      cmpRE: r['CMP of Rights Entitlement'],
      sizeAmount: r['Issue Size (Rs Cr)'],
    }));
    const out = {
      source: 'chittorgarh.com',
      fetchedAt: new Date().toISOString(),
      count: items.length,
      items,
    };
    rightsCache = { at: Date.now(), data: out };
    res.json(out);
  } catch (err) {
    console.error('[rights-issue] fetch failed:', err.message);
    res.status(502).json({ error: 'Failed to fetch rights issue data', detail: err.message });
  }
});

app.get('/api/precious-metals', async (_req, res) => {
  try {
    const [gold, silver] = await Promise.all([fetchGoldRates(), fetchSilverRates()]);
    res.json({ ...gold, silver });
  } catch (err) {
    console.error('[precious-metals] fetch failed:', err.message);
    res.status(502).json({ error: 'Failed to fetch gold rates', detail: err.message });
  }
});

app.get('/health', (_req, res) => res.json({ ok: true }));

async function telegramRequest(method, body) {
  const { data } = await axios.post(
    `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`,
    body,
    { timeout: 35000 }
  );
  return data.result;
}

const TELEGRAM_COMMAND_GUIDE =
  '--------------------------\nMarket Super Vision\n\nLive: /ipo_mainboard or /ipo_sme\nClosed: /ipo_mainboard_closed or /ipo_sme_closed';

async function sendTelegramMessage(chatId, text) {
  return telegramRequest('sendMessage', {
    chat_id: chatId,
    text: `${text}\n\n${TELEGRAM_COMMAND_GUIDE}`,
  });
}

function splitTelegramMessage(text, maxLength = 3900) {
  const chunks = [];
  let current = '';
  for (const line of text.split('\n')) {
    if (current && current.length + line.length + 1 > maxLength) {
      chunks.push(current);
      current = '';
    }
    current += `${current ? '\n' : ''}${line}`;
  }
  if (current) chunks.push(current);
  return chunks;
}

function firstNumber(text) {
  const match = String(text || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : NaN;
}

function lastNumber(text) {
  const matches = String(text || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/g);
  return matches?.length ? Number(matches[matches.length - 1]) : NaN;
}

function formatIpos(kind, rows, status) {
  const title = kind === 'sme' ? 'SME' : 'Mainboard';
  const statusLabel = status === 'closed' ? 'closed' : 'live / ongoing';
  if (!rows.length) return `${title} ${statusLabel} IPOs\n\nNo ${statusLabel} IPOs found.`;

  const lines = rows.map((row, index) => {
    const gmp = firstNumber(row.gmp);
    const price = lastNumber(row.priceRange);
    const gmpPercent = Number.isFinite(gmp) && Number.isFinite(price) && price > 0
      ? ` (${((gmp / price) * 100).toFixed(2)}%)`
      : '';
    const values = [
      `${index + 1}. ${row.companyName || row.symbol || 'Unknown IPO'}`,
      row.ipoDate && `IPO date: ${row.ipoDate}`,
      row.priceRange && `Price: ${row.priceRange}`,
      row.gmp && `GMP: ${row.gmp}${gmpPercent}`,
      row.qib && `QIB: ${row.qib}`,
      row.totalSub && `Total subscription: ${row.totalSub}`,
    ].filter(Boolean);
    return values.join('\n');
  });
  return `${title} ${statusLabel} IPOs (${rows.length})\n\n${lines.join('\n\n')}`;
}

async function startTelegramBot() {
  if (!TELEGRAM_BOT_TOKEN) {
    console.log('[telegram] disabled; set TELEGRAM_BOT_TOKEN to enable it');
    return;
  }

  let offset = 0;
  console.log('[telegram] bot polling enabled');
  while (true) {
    try {
      const updates = await telegramRequest('getUpdates', { timeout: 30, offset });
      for (const update of updates) {
        offset = update.update_id + 1;
        const message = update.message;
        if (!message?.text) continue;

        const [rawCommand, requestedKind = 'mainboard'] = message.text.trim().split(/\s+/);
        const command = rawCommand.toLowerCase();
        if (command === '/start' || command === '/help') {
          await sendTelegramMessage(message.chat.id, 'Welcome.');
          continue;
        }
        const ipoCommand = command.match(/^\/ipo_(mainboard|sme)(_(closed))?$/);
        if (command !== '/ipo' && !ipoCommand) continue;

        const kind = ipoCommand ? ipoCommand[1] : requestedKind.toLowerCase();
        const status = ipoCommand?.[2] ? 'closed' : 'current';
        if (!['mainboard', 'sme'].includes(kind)) {
          await sendTelegramMessage(message.chat.id, 'Invalid IPO command.');
          continue;
        }

        await sendTelegramMessage(
          message.chat.id,
          `Fetching ${status === 'closed' ? 'closed' : 'live'} IPO data...`
        );
        const { data } = await axios.get(`http://127.0.0.1:${PORT}/api/ipo/${kind}`, { timeout: 35000 });
        for (const chunk of splitTelegramMessage(formatIpos(kind, data[status] || [], status))) {
          await sendTelegramMessage(message.chat.id, chunk);
        }
      }
    } catch (error) {
      console.error('[telegram] polling failed:', error.message);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

const os = require('os');

function getLanIps() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const i of ifs[name] || []) {
      if (i.family === 'IPv4' && !i.internal) out.push(i.address);
    }
  }
  return out;
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[proxy] listening on http://localhost:${PORT}`);
  for (const ip of getLanIps()) {
    console.log(`[proxy]   network: http://${ip}:${PORT}`);
  }
  startTelegramBot();
});
