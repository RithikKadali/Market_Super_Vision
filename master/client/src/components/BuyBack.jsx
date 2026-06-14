import { useEffect, useState } from 'react';

const COLUMNS = [
  { key: 'company', label: 'Company' },
  { key: 'type', label: 'Type' },
  { key: 'buybackPrice', label: 'Buyback Price' },
  { key: 'marketPrice', label: 'CMP' },
  { key: 'premium', label: 'Premium' },
  { key: 'gap', label: 'Gap (₹)' },
  { key: 'recordDate', label: 'Record Date' },
  { key: 'openDate', label: 'Open' },
  { key: 'closeDate', label: 'Close' },
  { key: 'sizeAmount', label: 'Size (₹ Cr)' },
];

function fmtNum(v) {
  if (v === '' || v === null || v === undefined) return '—';
  const n = Number(v);
  if (!isFinite(n)) return String(v);
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);
}

function premium(r) {
  const b = Number(r.buybackPrice);
  const m = Number(r.marketPrice);
  if (!isFinite(b) || !isFinite(m) || m <= 0) return null;
  return ((b - m) / m) * 100;
}

export default function BuyBack() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/buyback');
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

  const items = data?.items || [];

  return (
    <div className="page">
      <h1 style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, margin: '0 0 8px' }}>
        Buy Back
        <a
          href="https://www.chittorgarh.com/report/latest-buyback-issues-in-india/80/"
          target="_blank"
          rel="noopener noreferrer"
          style={linkBtn}
        >
          Current Buyback Offers 2026 ↗
        </a>
        <button onClick={load} style={{ ...linkBtn, background: '#444' }}>
          ↻ Refresh
        </button>
        {data?.fetchedAt && (
          <span style={{ marginLeft: 12, fontSize: 12, color: '#666', fontWeight: 400 }}>
            Updated: {new Date(data.fetchedAt).toLocaleString()}
          </span>
        )}
      </h1>

      {loading && <p>Loading…</p>}
      {error && <p style={{ color: 'crimson' }}>Error: {error}</p>}

      {!loading && !error && data && (
        <section style={{ marginTop: 12 }}>
          <h2
            style={{
              fontSize: 16,
              margin: '8px 0',
              borderLeft: '4px solid #16a34a',
              paddingLeft: 8,
            }}
          >
            Ongoing &amp; Upcoming{' '}
            <span style={{ color: '#666', fontWeight: 400 }}>({items.length})</span>
          </h2>

          {items.length === 0 ? (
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
                  {items.map((r) => {
                    const prem = premium(r);
                    return (
                      <tr key={r.id} style={{ borderBottom: '1px solid #1f2937' }}>
                        {COLUMNS.map((c) => (
                          <td key={c.key} style={{ padding: '6px 10px' }}>
                            {c.key === 'company' ? (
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
                                {r.url ? (
                                  <a href={r.url} target="_blank" rel="noopener noreferrer">
                                    {r.company}
                                  </a>
                                ) : (
                                  <span>{r.company}</span>
                                )}
                              </span>
                            ) : c.key === 'premium' ? (
                              prem === null ? (
                                <span style={{ color: '#6b7280' }}>—</span>
                              ) : (
                                <span
                                  style={{
                                    color: prem >= 0 ? '#22c55e' : '#ef4444',
                                    fontWeight: 600,
                                  }}
                                >
                                  {prem >= 0 ? '+' : ''}
                                  {prem.toFixed(2)}%
                                </span>
                              )
                            ) : c.key === 'gap' ? (
                              (() => {
                                const b = Number(r.buybackPrice);
                                const m = Number(r.marketPrice);
                                if (!isFinite(b) || !isFinite(m)) {
                                  return <span style={{ color: '#6b7280' }}>—</span>;
                                }
                                const gap = b - m;
                                const flag = gap > 450;
                                const formula = `Gap = Buyback − CMP = ₹${fmtNum(b)} − ₹${fmtNum(m)} = ₹${fmtNum(gap)}${flag ? '  (> ₹450 → *)' : ''}`;
                                return (
                                  <span
                                    title={formula}
                                    style={{
                                      color: gap >= 0 ? '#22c55e' : '#ef4444',
                                      fontWeight: 600,
                                      cursor: 'help',
                                    }}
                                  >
                                    {flag ? '(*) ' : ''}₹{fmtNum(gap)}
                                  </span>
                                );
                              })()
                            ) : c.key === 'buybackPrice' || c.key === 'marketPrice' ? (
                              <span>₹{fmtNum(r[c.key])}</span>
                            ) : c.key === 'sizeAmount' ? (
                              <span>{fmtNum(r[c.key])}</span>
                            ) : (
                              r[c.key] || <span style={{ color: '#6b7280' }}>—</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
