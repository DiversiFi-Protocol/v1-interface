import { Component, type ErrorInfo, type ReactNode } from 'react';

import { reportPageError } from './reportPageError';

/**
 * Catches an error thrown while a page renders, so the page shows what went wrong inside the app shell instead of
 * React removing the whole app and leaving an empty dark screen. The shell keys it by address, so going to another page
 * starts it afresh.
 *
 * Plain version: if a page breaks, the menu and header stay, and the page says it broke and why, with a button to try
 * again.
 */
export default class PageErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | undefined }
> {
  state = { error: undefined as Error | undefined };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    reportPageError(error, info.componentStack ?? undefined);
  }

  render() {
    const { error } = this.state;
    if (error == null) return this.props.children;
    return (
      <main className="shell-page" data-testid="page-error">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: '36em' }}>
          <h1 className="h3">This page hit an error</h1>
          <p className="mono small dim" style={{ overflowWrap: 'anywhere' }}>
            {error.message}
          </p>
          <button
            type="button"
            className="small"
            style={{ alignSelf: 'flex-start', textDecoration: 'underline' }}
            onClick={() => window.location.reload()}
          >
            reload the page
          </button>
        </div>
      </main>
    );
  }
}
