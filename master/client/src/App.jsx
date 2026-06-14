import { useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './components/Dashboard.jsx';
import FiftyTwoWeekHigh from './components/FiftyTwoWeekHigh.jsx';
import Ipo from './components/Ipo.jsx';
import News from './components/News.jsx';
import Analysis from './components/Analysis.jsx';
import Trading from './components/Trading.jsx';
import BuyBack from './components/BuyBack.jsx';
import RightsIssue from './components/RightsIssue.jsx';
import PreciousMetals from './components/PreciousMetals.jsx';
import TaxReduction from './components/TaxReduction.jsx';

export default function App() {
  const [view, setView] = useState('dashboard');

  return (
    <div className="layout">
      <Sidebar active={view} onSelect={setView} />
      <main className="content">
        {view === 'dashboard' && <Dashboard />}
        {view === '52w-high' && <FiftyTwoWeekHigh />}
        {view === 'ipo' && <Ipo />}
        {view === 'news' && <News />}
        {view === 'trading' && <Trading />}
        {view === 'analysis' && <Analysis />}
        {view === 'buyback' && <BuyBack />}
        {view === 'rights' && <RightsIssue />}
        {view === 'precious-metals' && <PreciousMetals />}
        {view === 'tax-reduction' && <TaxReduction />}
      </main>
    </div>
  );
}
