// Display data for the app screens, copied from diversifi.tech (web/lib/coins.ts, web/components/brand.tsx).
// Colours, display names and issuers only: amounts, addresses and decimals always come from the client's
// constants and hooks (SUPPORTED_RESERVE_ASSETS, BACKED_TOKEN, and the live basket on v2), matched here by address.
import { mainnet } from 'viem/chains';

import { EXPLORER_URL, chainId } from '@/constants/chain';
import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import { SUPPORTED_RESERVE_ASSETS, type SupportedAsset } from '@/constants/tokens';

type Style = { t: string; s: number; color: string; issuer: string };

// Brand order (never reorder) keyed by lower-case mainnet address.
const STYLE: [string, Style][] = [
  [
    '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    { t: 'USDC', s: 30, color: 'var(--usdc)', issuer: 'Circle' },
  ],
  [
    '0x6b175474e89094c44da98b954eedeac495271d0f',
    { t: 'DAI', s: 15, color: 'var(--dai)', issuer: 'Sky' },
  ],
  [
    '0xdc035d45d973e3ec169d2276ddab16f1e407384f',
    { t: 'USDS', s: 15, color: 'var(--usds)', issuer: 'Sky' },
  ],
  [
    '0xdac17f958d2ee523a2206206994597c13d831ec7',
    { t: 'USDT', s: 10, color: 'var(--usdt)', issuer: 'Tether' },
  ],
  [
    '0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f',
    { t: 'GHO', s: 10, color: 'var(--gho)', issuer: 'Aave' },
  ],
  [
    '0xc5f0f7b66764f6ec8c8dff7ba683102295e16409',
    { t: 'FDUSD', s: 10, color: 'var(--fdusd)', issuer: 'First Digital' },
  ],
  [
    '0xcacd6fd266af91b8aed52accc382b4e165586e29',
    { t: 'frxUSD', s: 10, color: 'var(--frxusd)', issuer: 'Frax' },
  ],
];
const FALLBACK_COLORS = [
  'var(--usdc)',
  'var(--dai)',
  'var(--usds)',
  'var(--usdt)',
  'var(--gho)',
  'var(--fdusd)',
  'var(--frxusd)',
];

export type Coin = Style & { asset: SupportedAsset };

/** The client's reserve assets, in brand order, with display styling. Unknown assets keep their own symbol. */
export const COINS: Coin[] = (() => {
  const order = STYLE.map(([a]) => a);
  const byAddr = new Map(STYLE);
  return [...SUPPORTED_RESERVE_ASSETS]
    .sort((a, b) => {
      const ia = order.indexOf(a.address.toLowerCase());
      const ib = order.indexOf(b.address.toLowerCase());
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })
    .map((asset, i) => ({
      asset,
      ...(byAddr.get(asset.address.toLowerCase()) ?? {
        t: asset.symbol,
        s: 100 / SUPPORTED_RESERVE_ASSETS.length,
        color: FALLBACK_COLORS[i % FALLBACK_COLORS.length],
        issuer: asset.symbol,
      }),
    }));
})();

/** The v1 pool's basket in the order the screens draw it, for the reads that share one round (`useReserveFigures`). */
export const FIXED_BASKET: SupportedAsset[] = COINS.map((coin) => coin.asset);

/**
 * A live v2 basket (`useBasketCoins`), in the reserve manager's own order. A devnet stand-in coin takes the colour of
 * the coin it stands in for (mUSDC is drawn as USDC); every coin is its own issuer, because the app knows nothing
 * about who issues a coin it did not ship with. `s` is the coin's target share, which sets the width of its segment
 * until the reserve's own figures arrive.
 */
export const liveBasketCoins = (
  assets: readonly (SupportedAsset & { targetAllocation: number })[]
): Coin[] => {
  const colorBySymbol = new Map(STYLE.map(([, style]) => [style.t.toUpperCase(), style.color]));
  return assets.map((asset, i) => ({
    asset: { address: asset.address, symbol: asset.symbol, decimals: asset.decimals },
    t: asset.symbol,
    s: asset.targetAllocation * 100,
    color:
      colorBySymbol.get(asset.symbol.toUpperCase()) ??
      colorBySymbol.get(asset.symbol.replace(/^m(?=[A-Z])/, '').toUpperCase()) ??
      FALLBACK_COLORS[i % FALLBACK_COLORS.length],
    issuer: asset.symbol,
  }));
};

export const SITE = 'https://diversifi.tech';
/** The website's reserve page, or null off Ethereum: the page reads Ethereum's reserve, whatever network links to it. */
export const RESERVE_PAGE_URL: string | null = chainId === mainnet.id ? `${SITE}/#reserve` : null;
export const X_PROFILE = 'https://x.com/0xDiversiFi';
export const SUBSTACK = 'https://diversifi.substack.com';
/** A coin's balance in the reserve on the explorer, or undefined on a network without one. */
export const coinUrl = (c: Coin) =>
  EXPLORER_URL == null
    ? undefined
    : `${EXPLORER_URL}/token/${c.asset.address}?a=${RESERVE_MANAGER_ADDRESS}`;

export const f2 = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtK = (v: number) => '$' + (v / 1000).toFixed(1) + 'K';
export const hhmm = (ms: number) => {
  const d = new Date(ms);
  return (
    String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0')
  );
};
/** Round shares to one decimal by largest remainder so they total exactly 100.0. */
export function largestRemainder(weights: number[], total = 1000): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (w / sum) * total);
  const floor = raw.map(Math.floor);
  let left = total - floor.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - floor[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    floor[i]++;
  }
  return floor.map((v) => v / 10);
}
