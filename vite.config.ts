import react from '@vitejs/plugin-react';
import { BlockList, isIPv4 } from 'node:net';
import path from 'path';
import { type Plugin, type ProxyOptions, defineConfig, loadEnv } from 'vite';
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

/**
 * The peers the forwarded chain answers: this computer and Tailscale's addresses (100.64.0.0/10, fd7a:115c:a1e0::/48).
 * The chain signs as anvil's unlocked accounts for whoever asks, so a device that reaches the site some other way, such
 * as over the same Wi-Fi without Tailscale, gets the page but not the chain.
 */
const CHAIN_RPC_PEERS = new BlockList();
CHAIN_RPC_PEERS.addSubnet('127.0.0.0', 8, 'ipv4');
CHAIN_RPC_PEERS.addAddress('::1', 'ipv6');
CHAIN_RPC_PEERS.addSubnet('100.64.0.0', 10, 'ipv4');
CHAIN_RPC_PEERS.addSubnet('fd7a:115c:a1e0::', 48, 'ipv6');

/**
 * Forwards the local chain's RPC under the site's own address when `VITE_LOCAL_RPC_URL` is a path, such as
 * `/chain-rpc`: the dev server passes that path to `DEV_SERVER_CHAIN_RPC`, the chain as this computer reaches it. A
 * page opened from a phone or another computer then reaches the chain through the address it opened the site at,
 * since its own 127.0.0.1 is not this computer, and the chain can keep listening on this computer alone. Only
 * `CHAIN_RPC_PEERS` are forwarded.
 */
const chainRpcForwarding = (mode: string): Record<string, ProxyOptions> | undefined => {
  // With no prefix, every variable of the mode's env files and the shell, the shell's winning, as for the app itself.
  const env = loadEnv(mode, process.cwd(), '');
  const appRpc = env.VITE_LOCAL_RPC_URL ?? '';
  if (!appRpc.startsWith('/')) return undefined;
  const chainRpc = env.DEV_SERVER_CHAIN_RPC;
  if (!chainRpc) {
    throw new Error(
      `VITE_LOCAL_RPC_URL is the path ${appRpc} on the site, so DEV_SERVER_CHAIN_RPC must name the chain's RPC ` +
        'to forward it to, e.g. http://127.0.0.1:8555'
    );
  }
  // http-proxy appends the request's path to the target's; ignorePath sends each request to the target exactly.
  return {
    [appRpc]: {
      target: chainRpc,
      changeOrigin: true,
      ignorePath: true,
      // false answers 404 without forwarding. An IPv4-mapped IPv6 peer matches the IPv4 ranges.
      bypass: ({ socket: { remoteAddress: peer } }) =>
        peer !== undefined && CHAIN_RPC_PEERS.check(peer, isIPv4(peer) ? 'ipv4' : 'ipv6')
          ? undefined
          : false,
    },
  };
};

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  // The browser end-to-end tests run two dev servers at once; each keeps its prepared dependencies in a folder of its
  // own (playwright.config.ts), so neither deletes the other's files mid-run.
  cacheDir: process.env.DEV_SERVER_CACHE_DIR ?? 'node_modules/.vite',
  // The browser end-to-end tests also open the app under a host name other than localhost, so the page runs over plain
  // http the way it does on a Tailscale address; Vite answers only the host names it is told to. An IP address, such
  // as a Tailscale one, is always answered.
  server: {
    allowedHosts: process.env.DEV_SERVER_ALLOWED_HOSTS?.split(','),
    // `vite preview` forwards the same, as it takes the dev server's proxy when it has none of its own.
    proxy: command === 'serve' ? chainRpcForwarding(mode) : undefined,
  },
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
}));
