import { useState } from 'react';

export default function Sidebar({ active, onSelect }) {
  const [collapsed, setCollapsed] = useState(false);

  const items = [
    { id: 'dashboard', label: 'Dashboard', icon: '▦' },
    { id: 'precious-metals', label: 'Precious Metals', icon: '🥇' },
    { id: '52w-high', label: '52-Week High Stocks', icon: '▲' },
    { id: 'news', label: 'News', icon: '📰' },
    { id: 'analysis', label: 'Analysis', icon: '📊' },
    { id: 'ipo', label: 'IPO', icon: '🚀' },
    { id: 'trading', label: 'Trading', icon: '💹' },
    { id: 'buyback', label: 'Buy Back', icon: '🔁' },
    { id: 'rights', label: 'Rights Issue', icon: '🧾' },
    { id: 'tax-reduction', label: 'Tax Reduction', icon: '💰' },
  ];

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        {!collapsed && <span className="brand">Market Super Vision</span>}
        <button
          className="collapse-btn"
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>
      <nav className="nav">
        {items.map((it) => (
          <button
            key={it.id}
            className={`nav-item ${active === it.id ? 'active' : ''}`}
            onClick={() => onSelect(it.id)}
            title={it.label}
          >
            <span className="nav-icon">{it.icon}</span>
            {!collapsed && <span className="nav-label">{it.label}</span>}
          </button>
        ))}
      </nav>
    </aside>
  );
}
