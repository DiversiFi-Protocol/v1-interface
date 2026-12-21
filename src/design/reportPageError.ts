/**
 * Hands an error that broke a page to the dev server, which writes it to its own log (`devServerPageErrors` in
 * `vite.config.ts`), so an error seen on a phone or another computer can be read where the app is served. Only the dev
 * server has the channel; a built app sends nothing.
 *
 * Plain version: while the app runs from the developer's server, a page that breaks tells that server what broke.
 */
export const reportPageError = (error: unknown, componentStack?: string) => {
  if (!import.meta.hot) return;
  const asError = error instanceof Error ? error : new Error(String(error));
  import.meta.hot.send('dfi:page-error', {
    page: window.location.href,
    browser: navigator.userAgent,
    message: asError.message,
    stack: asError.stack,
    componentStack,
  });
};
