import { useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './components/Dashboard.jsx';
import FiftyTwoWeekHigh from './components/FiftyTwoWeekHigh.jsx';

export default function App() {
  const [view, setView] = useState('dashboard');

  return (
    <div className="layout">
      <Sidebar active={view} onSelect={setView} />
      <main className="content">
        {view === 'dashboard' && <Dashboard />}
        {view === '52w-high' && <FiftyTwoWeekHigh />}
      </main>
    </div>
  );
}
