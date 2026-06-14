import { useEffect, useState } from 'react';

const KARATS = ['24K', '22K', '18K'];
const RANGES = [
  { id: '1mo', label: '1M', interval: '1d' },
  { id: '6mo', label: '6M', interval: '1d' },
  { id: '1y', label: '1Y', interval: '1d' },
  { id: '5y', label: '5Y', interval: '1wk' },
];

function fmtINR(n) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n);
}

function GoldChart({ targetPrice, karat, endpoint = '/api/gold-history', title }) {
  const [range, setRange] = useState('6mo');
  const [hist, setHist] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const r = RANGES.find((x) => x.id === range);
    const interval = r?.interval || '1d';
    fetch(`${endpoint}?range=${range}&interval=${interval}`)
      .then((res) => res.json().then((j) => ({ res, j })))
      .then(({ res, j }) => {
        if (cancelled) return;
        if (!res.ok) throw new Error(j?.detail || j?.error || `HTTP ${res.status}`);
        setHist(j);
      })
      .catch((e) => !cancelled && setError(e.message || String(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [range, endpoint]);

  const W = 760;
  const H = 240;
  const padL = 56;
  const padR = 12;
  const padT = 12;
  const padB = 28;

  const pts = hist?.points || [];
  const rawCloses = pts.map((p) => p.c);
  // Rescale the ETF series so the most recent close equals today's spot 24K /g
  // price. GOLDBEES tracks physical gold, so a single multiplier yields a
  // reasonable INR/gram series for display.
  const latestRaw = rawCloses.length ? rawCloses[rawCloses.length - 1] : 0;
  const scale = targetPrice && latestRaw ? targetPrice / latestRaw : 1;
  const closes = rawCloses.map((c) => c * scale);
  const min = closes.length ? Math.min(...closes) : 0;
  const max = closes.length ? Math.max(...closes) : 1;
  const span = max - min || 1;
  const scaledPts = pts.map((p, i) => ({ t: p.t, c: closes[i] }));
  const xScale = (i) => padL + (i * (W - padL - padR)) / Math.max(1, pts.length - 1);
  const yScale = (c) => padT + (1 - (c - min) / span) * (H - padT - padB);

  const pathD = scaledPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.c).toFixed(1)}`)
    .join(' ');

  const first = closes[0];
  const last = closes[closes.length - 1];
  const change = first && last ? last - first : 0;
  const changePct = first ? (change / first) * 100 : 0;
  const up = change >= 0;
  const stroke = up ? '#22c55e' : '#ef4444';

  const yTicks = 4;
  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => min + (span * i) / yTicks);

  function onMove(e) {
    if (!scaledPts.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * W) / rect.width;
    const i = Math.max(
      0,
      Math.min(
        scaledPts.length - 1,
        Math.round(((x - padL) * (scaledPts.length - 1)) / (W - padL - padR))
      )
    );
    setHover({ i, p: scaledPts[i] });
  }

  return (
    <section style={{ marginTop: 18 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 8,
        }}
      >
        <h2 style={{ fontSize: 16, margin: 0 }}>
          {title || `${karat || '24K'} Gold / gram Trend`}{' '}
          <span style={{ color: '#94a3b8', fontWeight: 400, fontSize: 12 }}>
            (INR{hist?.symbol ? `, based on ${hist.symbol}` : ''})
          </span>
        </h2>
        {last !== undefined && (
          <span style={{ fontSize: 14 }}>
            <strong>{fmtINR(last)}</strong>{' '}
            <span style={{ color: stroke, fontWeight: 600 }}>
              {up ? '▲' : '▼'} {change.toFixed(2)} ({changePct.toFixed(2)}%)
            </span>
          </span>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              style={{
                padding: '4px 10px',
                fontSize: 12,
                border: '1px solid ' + (range === r.id ? '#1976d2' : '#cbd5e1'),
                background: range === r.id ? '#1976d2' : '#eef2f7',
                color: range === r.id ? '#fff' : '#222',
                borderRadius: 4,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {loading && <p>Loading chart…</p>}
      {error && <p style={{ color: 'crimson' }}>Error: {error}</p>}

      {!loading && !error && scaledPts.length > 1 && (
        <div
          style={{
            background: '#0b1220',
            border: '1px solid #1f2937',
            borderRadius: 8,
            padding: 8,
            position: 'relative',
          }}
        >
          <svg
            viewBox={`0 0 ${W} ${H}`}
            style={{ width: '100%', height: 'auto', display: 'block' }}
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
          >
            {ticks.map((v, i) => {
              const y = yScale(v);
              return (
                <g key={i}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="#1f2937"
                    strokeDasharray="3 3"
                  />
                  <text x={padL - 6} y={y + 4} fontSize="10" fill="#94a3b8" textAnchor="end">
                    {v.toFixed(2)}
                  </text>
                </g>
              );
            })}
            <path d={pathD} fill="none" stroke={stroke} strokeWidth="2" />
            {hover && (
              <g>
                <line
                  x1={xScale(hover.i)}
                  x2={xScale(hover.i)}
                  y1={padT}
                  y2={H - padB}
                  stroke="#475569"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={xScale(hover.i)}
                  cy={yScale(hover.p.c)}
                  r="3.5"
                  fill={stroke}
                  stroke="#fff"
                  strokeWidth="1"
                />
              </g>
            )}
            {scaledPts.length > 1 && (
              <>
                <text x={padL} y={H - 8} fontSize="10" fill="#94a3b8">
                  {new Date(scaledPts[0].t).toLocaleDateString()}
                </text>
                <text
                  x={W - padR}
                  y={H - 8}
                  fontSize="10"
                  fill="#94a3b8"
                  textAnchor="end"
                >
                  {new Date(scaledPts[scaledPts.length - 1].t).toLocaleDateString()}
                </text>
              </>
            )}
          </svg>
          {hover && (
            <div
              style={{
                position: 'absolute',
                top: 8,
                right: 12,
                background: '#111827',
                border: '1px solid #374151',
                padding: '4px 10px',
                borderRadius: 4,
                fontSize: 12,
                color: '#f1f5f9',
              }}
            >
              {new Date(hover.p.t).toLocaleDateString()} ·{' '}
              <strong>{fmtINR(hover.p.c)}</strong>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function PreciousMetals() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/precious-metals');
      const json = await res.json();
      if (!res.ok) throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      setData(json);
    } catch (e) {
      setError(e.message || String(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const linkBtn = {
    display: 'inline-block',
    padding: '4px 10px',
    background: '#1976d2',
    color: '#fff',
    borderRadius: 4,
    textDecoration: 'none',
    fontSize: 12,
    fontWeight: 500,
    marginLeft: 8,
    cursor: 'pointer',
    border: 'none',
  };

  const card = {
    flex: '1 1 0',
    minWidth: 200,
    padding: '14px 18px',
    borderRadius: 8,
    background: '#0b1220',
    color: '#f1f5f9',
    border: '1px solid #1f2937',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    cursor: 'pointer',
    transition: 'border-color 120ms, transform 120ms',
  };

  const activeCard = { ...card, borderColor: '#1976d2', transform: 'translateY(-1px)' };

  const detailHint = {
    marginTop: 4,
    fontSize: 11,
    color: '#94a3b8',
    alignSelf: 'flex-end',
  };

  const toggle = (key) => setExpanded((cur) => (cur === key ? null : key));

  return (
    <div className="page">
      <h1 style={{ display: 'flex', alignItems: 'center', margin: '0 0 8px' }}>
        Precious Metals
        <a
          href="https://groww.in/gold-rates"
          target="_blank"
          rel="noopener noreferrer"
          style={linkBtn}
        >
          Groww ↗
        </a>
        <button onClick={load} style={{ ...linkBtn, background: '#444' }}>
          ↻ Refresh
        </button>
        {data?.asOf && (
          <span style={{ marginLeft: 12, fontSize: 12, color: '#666', fontWeight: 400 }}>
            As of: {data.asOf}
          </span>
        )}
      </h1>

      {loading && <p>Loading…</p>}
      {error && <p style={{ color: 'crimson' }}>Error: {error}</p>}

      {!loading && !error && data && (
        <>
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 12,
              marginTop: 8,
            }}
          >
            {KARATS.map((k) => {
              const row = data[k] || {};
              const up = (row.change || 0) >= 0;
              const key = `gold-${k}`;
              const isOpen = expanded === key;
              return (
                <div
                  key={k}
                  style={isOpen ? activeCard : card}
                  onClick={() => toggle(key)}
                  role="button"
                  tabIndex={0}
                >
                  <div style={{ fontSize: 13, color: '#94a3b8' }}>{k} Gold / gram</div>
                  <div style={{ fontSize: 24, fontWeight: 700 }}>{fmtINR(row.perGram)}</div>
                  {row.changePct !== undefined && (
                    <div style={{ fontSize: 13, color: up ? '#22c55e' : '#ef4444' }}>
                      {up ? '▲' : '▼'} {row.change > 0 ? '+' : ''}
                      {row.change} ({row.changePct}%)
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: '#6b7280' }}>
                    {fmtINR(row.per10g)} / 10g
                  </div>
                  <div style={detailHint}>{isOpen ? 'Hide details ▲' : 'Details ▼'}</div>
                </div>
              );
            })}
          </div>

          {expanded === 'gold-24K' && (
            <GoldChart karat="24K" targetPrice={data['24K']?.perGram} />
          )}
          {expanded === 'gold-22K' && (
            <GoldChart karat="22K" targetPrice={data['22K']?.perGram} />
          )}
          {expanded === 'gold-18K' && (
            <GoldChart karat="18K" targetPrice={data['18K']?.perGram} />
          )}

          {data.silver && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 12,
                marginTop: 12,
              }}
            >
              {[
                { key: 'silver-gram', label: 'Silver / gram', row: data.silver.perGram },
                { key: 'silver-kg', label: 'Silver / kg', row: data.silver.perKg },
              ].map(({ key, label, row }) => {
                if (!row) return null;
                const up = (row.change || 0) >= 0;
                const isOpen = expanded === key;
                return (
                  <div
                    key={key}
                    style={isOpen ? activeCard : card}
                    onClick={() => toggle(key)}
                    role="button"
                    tabIndex={0}
                  >
                    <div style={{ fontSize: 13, color: '#94a3b8' }}>{label}</div>
                    <div style={{ fontSize: 24, fontWeight: 700 }}>{fmtINR(row.price)}</div>
                    {row.changePct !== undefined && (
                      <div style={{ fontSize: 13, color: up ? '#22c55e' : '#ef4444' }}>
                        {up ? '▲' : '▼'} {row.change > 0 ? '+' : ''}
                        {row.change} ({row.changePct}%)
                      </div>
                    )}
                    <div style={detailHint}>{isOpen ? 'Hide details ▲' : 'Details ▼'}</div>
                  </div>
                );
              })}
            </div>
          )}

          {expanded === 'silver-gram' && data.silver?.perGram && (
            <GoldChart
              endpoint="/api/silver-history"
              title="Silver / gram Trend"
              targetPrice={data.silver.perGram.price}
            />
          )}
          {expanded === 'silver-kg' && data.silver?.perKg && (
            <GoldChart
              endpoint="/api/silver-history"
              title="Silver / kg Trend"
              targetPrice={data.silver.perKg.price}
            />
          )}
        </>
      )}
    </div>
  );
}
