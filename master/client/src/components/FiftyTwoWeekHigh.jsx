import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';

function normalize(source, payload) {
  if (!payload) return [];

  if (source === 'NSE') {
    const rows = payload.data?.data || payload.data || [];
    return rows.map((r) => ({
      Exchange: 'NSE',
      Symbol: r.symbol,
      Name: r.comapnyName ?? r.companyName ?? r.symbol,
      Series: r.series,
      LTP: r.ltp ?? r.lastPrice,
      PrevClose: r.prevClose,
      Change: r.change,
      PercentChange: r.pChange,
      New52WHigh: r.new52WHL ?? r.new_52WHL,
      Prev52WHigh: r.prev52WHL ?? r.prev_52WHL,
      HighDate: r.prevHLDate ?? r.new52WHLDt ?? r.dt52WHL,
    }));
  }

  if (source === 'BSE') {
    const root = payload.data || payload;
    const rows = root.Table || root.HighLow || root || [];
    const list = Array.isArray(rows) ? rows : [];
    return list.map((r) => ({
      Exchange: 'BSE',
      Symbol: r.SCRIP_CD ?? r.scrip_cd ?? r.ScripCode,
      Name: r.ScripName ?? r.scrip_name ?? r.LongName,
      Series: r.Scrip_grp ?? r.Group ?? r.group ?? '',
      LTP: r.LTP ?? r.ltradert ?? r.CurrPrice,
      PrevClose: r.PrevClose ?? r.prev_close,
      Change: r.Change ?? r.change,
      PercentChange: r.PerChange ?? r.per_change,
      New52WHigh: r.Cur52wkHigh ?? r.high_val ?? r.High52Week,
      Prev52WHigh: r.Prev52wkHigh ?? r.prev_high,
      HighDate: (r.Cur52wkHighDT ?? r.high_dt ?? '').toString().slice(0, 10),
    }));
  }

  return [];
}

async function fetchJson(url) {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.detail || body.error || `HTTP ${res.status}`);
  }
  return body;
}

export default function FiftyTwoWeekHigh() {
  const [active, setActive] = useState('NSE');
  const [nse, setNse] = useState({ rows: [], fetchedAt: null });
  const [bse, setBse] = useState({ rows: [], fetchedAt: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState({ key: null, dir: 'desc' });

  async function load(which) {
    setLoading(true);
    setError('');
    try {
      if (which === 'NSE' || which === 'BOTH') {
        const r = await fetchJson('/api/nse/52w-high');
        setNse({ rows: normalize('NSE', r), fetchedAt: r.fetchedAt });
      }
      if (which === 'BSE' || which === 'BOTH') {
        const r = await fetchJson('/api/bse/52w-high');
        setBse({ rows: normalize('BSE', r), fetchedAt: r.fetchedAt });
      }
    } catch (e) {
      setError(`${which}: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load('BOTH');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = active === 'NSE' ? nse : bse;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    let rows = current.rows;
    if (q) {
      rows = rows.filter((r) =>
        [r.Symbol, r.Name].some((v) =>
          String(v ?? '').toLowerCase().includes(q)
        )
      );
    }
    if (sort.key) {
      const dir = sort.dir === 'asc' ? 1 : -1;
      rows = [...rows].sort((a, b) => {
        const av = a[sort.key];
        const bv = b[sort.key];
        const aEmpty = av === null || av === undefined || av === '';
        const bEmpty = bv === null || bv === undefined || bv === '';
        if (aEmpty && bEmpty) return 0;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        const an = typeof av === 'number' ? av : parseFloat(av);
        const bn = typeof bv === 'number' ? bv : parseFloat(bv);
        if (!Number.isNaN(an) && !Number.isNaN(bn)) {
          return (an - bn) * dir;
        }
        return String(av).localeCompare(String(bv)) * dir;
      });
    }
    return rows;
  }, [current.rows, filter, sort]);

  function toggleSort(col) {
    setSort((prev) => {
      if (prev.key !== col) return { key: col, dir: 'desc' };
      if (prev.dir === 'desc') return { key: col, dir: 'asc' };
      return { key: null, dir: 'desc' };
    });
  }

  function exportExcel(scope) {
    const wb = XLSX.utils.book_new();
    const stamp = new Date().toISOString().slice(0, 10);

    if (scope === 'NSE' || scope === 'BOTH') {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(nse.rows),
        'NSE_52W_High'
      );
    }
    if (scope === 'BSE' || scope === 'BOTH') {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(bse.rows),
        'BSE_52W_High'
      );
    }

    const name =
      scope === 'BOTH'
        ? `52W_High_BSE_NSE_${stamp}.xlsx`
        : `52W_High_${scope}_${stamp}.xlsx`;
    XLSX.writeFile(wb, name);
  }

  const columns = [
    'Exchange',
    'Symbol',
    'Name',
    'Series',
    'LTP',
    'PrevClose',
    'Change',
    'PercentChange',
    'New52WHigh',
    'Prev52WHigh',
    'HighDate',
  ];

  return (
    <div className="page">
      <h1>52-Week High Stocks</h1>
      <div className="subtitle">
        Live data from the official NSE and BSE endpoints.
      </div>

      <div className="tabs">
        <div
          className={`tab ${active === 'NSE' ? 'active' : ''}`}
          onClick={() => setActive('NSE')}
        >
          NSE ({nse.rows.length})
        </div>
        <div
          className={`tab ${active === 'BSE' ? 'active' : ''}`}
          onClick={() => setActive('BSE')}
        >
          BSE ({bse.rows.length})
        </div>
      </div>

      <div className="toolbar">
        <button disabled={loading} onClick={() => load(active)}>
          {loading ? 'Loading…' : `Refresh ${active}`}
        </button>
        <button
          className="secondary"
          disabled={loading}
          onClick={() => load('BOTH')}
        >
          Refresh Both
        </button>
        <input
          className="search"
          placeholder="Filter by symbol or name…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          className="success"
          disabled={!current.rows.length}
          onClick={() => exportExcel(active)}
        >
          Download {active} (.xlsx)
        </button>
        <button
          className="success"
          disabled={!nse.rows.length && !bse.rows.length}
          onClick={() => exportExcel('BOTH')}
        >
          Download Both (.xlsx)
        </button>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="meta">
        {current.fetchedAt
          ? `Fetched at ${new Date(current.fetchedAt).toLocaleString()} · ${filtered.length} rows`
          : 'No data yet.'}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((c) => {
                const isActive = sort.key === c;
                const arrow = !isActive
                  ? '⇅'
                  : sort.dir === 'desc'
                  ? '▼'
                  : '▲';
                return (
                  <th
                    key={c}
                    className="sortable"
                    onClick={() => toggleSort(c)}
                    title={
                      !isActive
                        ? 'Sort high → low'
                        : sort.dir === 'desc'
                        ? 'Sort low → high'
                        : 'Clear sort'
                    }
                  >
                    <span className="th-label">{c}</span>
                    <span className={`sort-arrow ${isActive ? 'active' : ''}`}>
                      {arrow}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filtered.map((r, i) => (
              <tr key={`${r.Symbol}-${i}`}>
                {columns.map((c) => (
                  <td key={c}>{r[c] ?? ''}</td>
                ))}
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td
                  colSpan={columns.length}
                  style={{ textAlign: 'center', padding: 24 }}
                >
                  No rows.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
