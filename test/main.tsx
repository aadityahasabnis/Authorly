import React, { Component, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../src/styles/editor.css';
import '../src/styles/renderer.css';
import './demo.css';
import { DemoThemeContext, type DemoThemeContextValue } from './DemoThemeContext';
import { Playground } from './Playground';
import { Examples } from './Examples';
import { TestSuitePage } from './TestSuitePage';

export type DemoRoute = 'playground' | 'examples' | 'test';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class DemoErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="demo-error-boundary" role="alert">
          <h2>Something went wrong</h2>
          <p className="demo-muted">{this.state.message}</p>
          <button
            type="button"
            className="demo-btn demo-btn-active"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface RouteState {
  route: DemoRoute;
  initialPreviewMode: 'renderer' | 'html';
}

function parseHash(hash: string): RouteState {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean === 'examples' || clean === 'developer' || clean === 'docs') {
    return { route: 'examples', initialPreviewMode: 'renderer' };
  }
  if (clean === 'test') {
    return { route: 'test', initialPreviewMode: 'renderer' };
  }
  if (clean === 'preview') {
    return { route: 'playground', initialPreviewMode: 'html' };
  }
  return { route: 'playground', initialPreviewMode: 'renderer' };
}

const ROUTE_TITLES: Record<DemoRoute, string> = {
  playground: 'Authorly Editor — Playground',
  examples: 'Authorly Editor — Examples',
  test: 'Authorly Editor — Test Suite',
};

const App: React.FC = () => {
  const [routeState, setRouteState] = useState<RouteState>(() => parseHash(window.location.hash));
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  useEffect(() => {
    const handleHashChange = () => {
      setRouteState(parseHash(window.location.hash));
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    document.title = ROUTE_TITLES[routeState.route];
  }, [routeState.route]);

  const themeValue: DemoThemeContextValue = {
    darkMode,
    toggleDarkMode: () => setDarkMode((prev) => !prev),
  };

  return (
    <DemoThemeContext.Provider value={themeValue}>
      <div className="demo-root" data-theme={darkMode ? 'dark' : 'light'}>
        <header className="demo-nav">
          <div className="demo-nav-inner">
            <a href="#playground" className="demo-brand">
              <span>Authorly</span>
              <span className="demo-muted">Demo</span>
            </a>

            <nav className="demo-nav-links" aria-label="Demo navigation">
              <a
                href="#playground"
                className="demo-nav-link"
                aria-current={routeState.route === 'playground' ? 'page' : undefined}
              >
                Playground
              </a>
              <a
                href="#examples"
                className="demo-nav-link"
                aria-current={routeState.route === 'examples' ? 'page' : undefined}
              >
                Examples
              </a>
              <a
                href="#test"
                className="demo-nav-link"
                aria-current={routeState.route === 'test' ? 'page' : undefined}
              >
                Test Suite
              </a>
            </nav>

            <button
              type="button"
              className="demo-btn"
              onClick={themeValue.toggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        <DemoErrorBoundary>
          {routeState.route === 'playground' && (
            <Playground initialPreviewMode={routeState.initialPreviewMode} />
          )}
          {routeState.route === 'examples' && <Examples />}
          {routeState.route === 'test' && <TestSuitePage />}
        </DemoErrorBoundary>
      </div>
    </DemoThemeContext.Provider>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
