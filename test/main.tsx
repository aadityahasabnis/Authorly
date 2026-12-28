import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../src/styles/authorly.css';
import './demo.css';
import { DemoThemeContext, type DemoTheme } from './DemoThemeContext';
import { Playground } from './Playground';
import { Examples } from './Examples';
import { TestSuitePage } from './TestSuitePage';

type Route = 'playground' | 'examples' | 'test';

function parseRoute(hash: string): Route {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean === 'examples') return 'examples';
  if (clean === 'test') return 'test';
  return 'playground';
}

const App: React.FC = () => {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const [theme, setTheme] = useState<DemoTheme>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  );

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <DemoThemeContext.Provider value={{ theme, setTheme }}>
      <div className="demo-root" data-theme={theme === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme}>
        <header className="demo-nav">
          <div className="demo-nav-inner">
            <a href="#playground" className="demo-brand">
              <span>Authorly</span>
              <span className="demo-version">v2.0</span>
            </a>

            <nav className="demo-nav-links" aria-label="Demo navigation">
              <a href="#playground" className="demo-nav-link" aria-current={route === 'playground' ? 'page' : undefined}>
                Playground
              </a>
              <a href="#examples" className="demo-nav-link" aria-current={route === 'examples' ? 'page' : undefined}>
                Examples
              </a>
              <a href="#test" className="demo-nav-link" aria-current={route === 'test' ? 'page' : undefined}>
                Test Suite
              </a>
            </nav>

            <select
              aria-label="Color theme"
              className="demo-btn"
              value={theme}
              onChange={(e) => setTheme(e.target.value as DemoTheme)}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
              <option value="high-contrast">High Contrast</option>
            </select>
          </div>
        </header>

        {route === 'playground' && <Playground />}
        {route === 'examples' && <Examples />}
        {route === 'test' && <TestSuitePage />}
      </div>
    </DemoThemeContext.Provider>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
