import react from '@vitejs/plugin-react';
import path from 'path';
import { type Plugin, defineConfig } from 'vite';
import svgr from 'vite-plugin-svgr';

/**
 * Writes the errors that break a page in a browser (`src/design/reportPageError.ts`) to the dev server's log, so an
 * error on a phone or another computer can be read where the app is served.
 */
const devServerPageErrors = (): Plugin => ({
  name: 'dfi-page-errors',
  apply: 'serve',
  configureServer(server) {
    server.ws.on('dfi:page-error', (report: Record<string, unknown>) => {
      server.config.logger.error(
        `[page error] ${String(report.message)}\n  page: ${String(report.page)}\n  browser: ${String(report.browser)}\n${String(report.stack ?? '')}${String(report.componentStack ?? '')}`,
        { timestamp: true }
      );
    });
  },
});

// https://vite.dev/config/
export default defineConfig({
  // The browser end-to-end tests run two dev servers at once; each keeps its prepared dependencies in a folder of its
  // own (playwright.config.ts), so neither deletes the other's files mid-run.
  cacheDir: process.env.DEV_SERVER_CACHE_DIR ?? 'node_modules/.vite',
  // The browser end-to-end tests also open the app under a host name other than localhost, so the page runs over plain
  // http the way it does on a Tailscale address; Vite answers only the host names it is told to. An IP address, such
  // as a Tailscale one, is always answered.
  server: { allowedHosts: process.env.DEV_SERVER_ALLOWED_HOSTS?.split(',') },
  plugins: [
    react(),
    devServerPageErrors(),
    svgr({
      svgrOptions: {
        plugins: ['@svgr/plugin-svgo', '@svgr/plugin-jsx'],
        svgoConfig: {
          floatPrecision: 2,
        },
      },
      include: '**/*.svg',
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
