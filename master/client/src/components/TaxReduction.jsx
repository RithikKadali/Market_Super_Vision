export default function TaxReduction() {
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
        Tax Reduction
        <a
          href="https://cleartax.in/s/tax-saving-options"
          target="_blank"
          rel="noopener noreferrer"
          style={linkBtn}
        >
          Tax Saving Options ↗
        </a>
        <a
          href="https://www.incometax.gov.in/iec/foportal/"
          target="_blank"
          rel="noopener noreferrer"
          style={linkBtn}
        >
          Income Tax Portal ↗
        </a>
      </h1>
      <p style={{ color: '#666' }}>
        Tax-saving strategies, deductions &amp; planning tools — coming soon.
      </p>
    </div>
  );
}
