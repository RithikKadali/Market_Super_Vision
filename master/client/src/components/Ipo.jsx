import { useEffect, useState } from 'react';

const TABS = [
  { id: 'mainboard', label: 'Mainboard IPOs' },
  { id: 'sme', label: 'SME IPOs' },
];

const COLUMNS = [
  { key: 'symbol', label: 'Symbol' },
  { key: 'companyName', label: 'Company' },
  { key: 'ipoType', label: 'Type' },
  { key: 'ipoDate', label: 'IPO Date' },
  { key: 'listingDate', label: 'Listing Date' },
  { key: 'priceRange', label: 'Price Range' },
  { key: 'gmp', label: 'GMP' },
  { key: 'qib', label: 'QIB (x)' },
  { key: 'totalSub', label: 'Total (x)' },
  { key: 'companyInfo', label: 'Company Info' },
  { key: 'comment', label: 'Comment' },
];

// Extract the first ₹-amount from a string like "₹12" or "₹62 – ₹66".
function firstNumber(text) {
  const m = String(text || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
}

// Use the upper end of the price range as the issue price for % calc.
function lastNumber(text) {
  const nums = String(text || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/g);
  return nums && nums.length ? Number(nums[nums.length - 1]) : NaN;
}

function gmpPercent(row) {
  const gmp = firstNumber(row?.gmp);
  const price = lastNumber(row?.priceRange);
  if (!gmp || !price || !isFinite(gmp) || !isFinite(price) || price <= 0) return '';
  return `${((gmp / price) * 100).toFixed(2)}%`;
}

export default function Ipo() {
  const [tab, setTab] = useState('mainboard');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState({ current: [], upcoming: [], closed: [], fetchedAt: '' });

  async function load(kind) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/ipo/${kind}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      setData({
        current: Array.isArray(json.current) ? json.current : [],
        upcoming: Array.isArray(json.upcoming) ? json.upcoming : [],
        closed: Array.isArray(json.closed) ? json.closed : [],
        fetchedAt: json.fetchedAt || '',
      });
    } catch (e) {
      setError(e.message || String(e));
      setData({ current: [], upcoming: [], closed: [], fetchedAt: '' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(tab);
  }, [tab]);

  const tabBtn = (isActive) => ({
    padding: '6px 14px',
    marginRight: 8,
    background: isActive ? '#1976d2' : '#eef2f7',
    color: isActive ? '#fff' : '#222',
    border: '1px solid ' + (isActive ? '#1976d2' : '#cbd5e1'),
    borderRadius: 4,
    fontWeight: 600,
    cursor: 'pointer',
  });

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

  return (
    <div className="page">
      <h1 style={{ display: 'flex', alignItems: 'center', margin: '0 0 8px' }}>
        IPO
        <a href="https://zerodha.com/ipo/" target="_blank" rel="noopener noreferrer" style={linkBtn}>
          Zerodha ↗
        </a>
        <a
          href="https://www.chittorgarh.com/report/ipo-subscription-status-live-bidding-data-bse-nse/21/"
          target="_blank"
          rel="noopener noreferrer"
          style={linkBtn}
        >
          Live Subscription (BSE/NSE) ↗
        </a>
        <button onClick={() => load(tab)} style={{ ...linkBtn, background: '#444' }}>
          ↻ Refresh
        </button>
        {data.fetchedAt && (
          <span style={{ marginLeft: 12, fontSize: 12, color: '#666', fontWeight: 400 }}>
            Updated: {new Date(data.fetchedAt).toLocaleString()}
          </span>
        )}
      </h1>

      <div style={{ margin: '4px 0 8px' }}>
        {TABS.map((t) => (
          <button key={t.id} style={tabBtn(tab === t.id)} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {loading && <p>Loading…</p>}
      {error && <p style={{ color: 'crimson' }}>Error: {error}</p>}

      {!loading && !error && (
        <>
          <IpoTable title="Live / Ongoing" rows={data.current} accent="#16a34a" />
          <IpoTable title="Upcoming" rows={data.upcoming} accent="#d97706" />
          <IpoTable title="Closed" rows={data.closed} accent="#6b7280" />
        </>
      )}
    </div>
  );
}

function IpoTable({ title, rows, accent }) {
  return (
    <section style={{ marginTop: 20 }}>
      <h2
        style={{
          fontSize: 16,
          margin: '8px 0',
          borderLeft: `4px solid ${accent}`,
          paddingLeft: 8,
        }}
      >
        {title} <span style={{ color: '#666', fontWeight: 400 }}>({rows.length})</span>
      </h2>
      {rows.length === 0 ? (
        <p style={{ color: '#666' }}>No data.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              borderCollapse: 'collapse',
              width: '100%',
              fontSize: 13,
              background: '#000',
              color: '#f1f5f9',
            }}
          >
            <thead>
              <tr style={{ background: '#1f2937', textAlign: 'left' }}>
                {COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    style={{
                      padding: '8px 10px',
                      borderBottom: '1px solid #374151',
                      color: '#e5e7eb',
                    }}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #1f2937' }}>
                  {COLUMNS.map((c) => (
                    <td key={c.key} style={{ padding: '6px 10px' }}>
                      {c.key === 'symbol' && r.url ? (
                        <a href={r.url} target="_blank" rel="noopener noreferrer">
                          {r.symbol}
                        </a>
                      ) : c.key === 'companyName' ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          {r.logo && (
                            <img
                              src={r.logo}
                              alt=""
                              width={24}
                              height={24}
                              style={{
                                borderRadius: 4,
                                background: '#fff',
                                objectFit: 'contain',
                                flex: '0 0 24px',
                              }}
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          )}
                          <span>{r.companyName}</span>
                        </span>
                      ) : c.key === 'gmp' ? (
                        r.gmp ? (
                          (() => {
                            const pct = gmpPercent(r);
                            const pctNum = pct ? parseFloat(pct) : NaN;
                            const flag = isFinite(pctNum) && pctNum > 25;
                            return (
                              <span style={{ color: '#22c55e', fontWeight: 600 }}>
                                {flag ? `(*) ${r.gmp}` : r.gmp}
                                {pct && (
                                  <span style={{ color: '#94a3b8', fontWeight: 400, marginLeft: 6 }}>
                                    ({pct})
                                  </span>
                                )}
                              </span>
                            );
                          })()
                        ) : (
                          <span style={{ color: '#6b7280' }}>—</span>
                        )
                      ) : c.key === 'qib' ? (
                        (() => {
                          const raw = r.qib;
                          if (!raw) return <span style={{ color: '#6b7280' }}>—</span>;
                          const n = parseFloat(String(raw).replace(/[^\d.]/g, ''));
                          const color = !isFinite(n) || n === 0 ? '#9ca3af' : n >= 1 ? '#22c55e' : '#f59e0b';
                          const display = isFinite(n) && n > 50 ? `(*) ${raw}` : raw;
                          return (
                            <span
                              style={{ color, fontWeight: 600 }}
                              title={isFinite(n) && n > 50 ? `${raw} (>50x)` : undefined}
                            >
                              {display}
                            </span>
                          );
                        })()
                      ) : c.key === 'totalSub' ? (
                        (() => {
                          const raw = r.totalSub;
                          if (!raw) return <span style={{ color: '#6b7280' }}>—</span>;
                          const n = parseFloat(String(raw).replace(/[^\d.]/g, ''));
                          const color = !isFinite(n) || n === 0 ? '#9ca3af' : n >= 1 ? '#22c55e' : '#f59e0b';
                          return <span style={{ color, fontWeight: 600 }}>{raw}</span>;
                        })()
                      ) : c.key === 'companyInfo' ? (
                        <span style={{ color: '#6b7280', fontStyle: 'italic' }}>
                          Coming soon
                        </span>
                      ) : c.key === 'comment' ? (
                        <span style={{ color: '#6b7280', fontStyle: 'italic' }}>
                          Coming soon
                        </span>
                      ) : (
                        r[c.key]
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
