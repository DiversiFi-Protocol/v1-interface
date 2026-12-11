import { Address, zeroAddress } from 'viem';
import { mainnet, sepolia, hardhat } from 'viem/chains';

import { envVar } from './environment';
import { LOCAL_DEPLOYMENT } from './localDeployment';
import type { PoolKey } from './uniswap';

/**
 * The reserve basket behind DFiUSD: the v1 BackingPool on Ethereum and Sepolia, the ReserveManagerV2 from the
 * deployment record on the local chain (`constants/localDeployment.ts`). Ported from v2-interface's
 * `constants/contracts.ts`.
 *
 * Both contracts answer the reserve reads this app makes on either, with identical signatures:
 * `getAssetParams(address)`, `getSpecificReservesScaled(address)` and `getTotalReservesScaled()`, with the same
 * `(address, uint88, uint8)` asset tuple. Where they differ, the app splits on `RESERVE_MANAGER_IS_V2` below.
 * The zero address on a local build without a record, where the app says DFiUSD is not on this network.
 */
export const RESERVE_MANAGER_ADDRESS: Address = (
  {
    [mainnet.id]: '0x8978F3A0227453Dd0821bC8A85e4bEF96DAF8327',
    [sepolia.id]: '0x8978F3A0227453Dd0821bC8A85e4bEF96DAF8327',
    [hardhat.id]: LOCAL_DEPLOYMENT?.reserveManager ?? zeroAddress,
  } satisfies Record<number, Address>
)[envVar.chainId];

/** Whether this network has DFiUSD's reserve: the DFiUSD section and its screen exist only where it does. */
export const RESERVE_MANAGER_AVAILABLE = RESERVE_MANAGER_ADDRESS !== zeroAddress;

/**
 * Whether `RESERVE_MANAGER_ADDRESS` is a v2 ReserveManagerV2 rather than the v1 BackingPool.
 *
 * Only v2 lets a portfolio manager draw reserves out to invest them, so only there does `getTotalReservesScaled()`
 * (held plus drawn) differ from `getAvailableReservesScaled()` (held). v1 has no such getter, and reading it there
 * reverts. On v2 the basket is read from the contract while the app runs, and every mint and redeem goes through
 * `MINT_BURN_ROUTER_ADDRESS`; on v1 the app keeps its fixed basket and calls the pool directly, as it always has.
 */
export const RESERVE_MANAGER_IS_V2 = envVar.chainId === hardhat.id && LOCAL_DEPLOYMENT != null;

/**
 * The MintBurnRouter every v2 mint and redeem goes through. The reserve manager's own `mint` and `burn` take no
 * most-you-pay, no least-you-get and no deadline, so a fee change or a rebalance that lands first changes what a
 * waiting call takes or pays. The router takes a limit per coin and a deadline, and refuses rather than land outside
 * them. Basket coins for a mint and DFiUSD for a redeem are approved to it, not to the reserve manager.
 *
 * Null on Ethereum and Sepolia, which keep the v1 pool, and on a local record without a router, where the screen
 * offers no mint or redeem rather than calling the reserve manager without limits.
 *
 * Plain version: on the test chain, minting and redeeming go through a small contract that lets you say "take at
 * most this much", "pay me at least this much" and "only until this time".
 */
export const MINT_BURN_ROUTER_ADDRESS: Address | null =
  envVar.chainId === hardhat.id ? (LOCAL_DEPLOYMENT?.mintBurnRouter ?? null) : null;

/**
 * The Uniswap v4 periphery a wallet swaps through: the quoter, the Universal Router and Permit2. Uniswap's own
 * deployments on Ethereum and Sepolia; on the local chain, the venue the deployment record names, or the zero
 * address where it names none (`SWAP_VENUE_AVAILABLE`).
 */
export const UNISWAP_V4_QUOTER_ADDRESS: Address = (
  {
    [mainnet.id]: '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203',
    [sepolia.id]: '0x61b3f2011a92d183c7dbadbda940a7555ccf9227',
    [hardhat.id]: LOCAL_DEPLOYMENT?.swapVenue?.quoter ?? zeroAddress,
  } satisfies Record<number, Address>
)[envVar.chainId];

export const UNISWAP_V4_ROUTER_ADDRESS: Address = (
  {
    [mainnet.id]: '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af',
    [sepolia.id]: '0x3A9D48AB9751398BbFa63ad67599Bb04e4BdF98b',
    [hardhat.id]: LOCAL_DEPLOYMENT?.swapVenue?.universalRouter ?? zeroAddress,
  } satisfies Record<number, Address>
)[envVar.chainId];

export const PERMIT2_ADDRESS: Address = (
  {
    [mainnet.id]: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    [sepolia.id]: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    [hardhat.id]: LOCAL_DEPLOYMENT?.swapVenue?.permit2 ?? zeroAddress,
  } satisfies Record<number, Address>
)[envVar.chainId];

/**
 * Whether this network has somewhere to swap. False only on a local chain whose record names no complete venue:
 * the swap tab then says so, and never quotes against or approves the zero address.
 */
export const SWAP_VENUE_AVAILABLE =
  UNISWAP_V4_QUOTER_ADDRESS !== zeroAddress &&
  UNISWAP_V4_ROUTER_ADDRESS !== zeroAddress &&
  PERMIT2_ADDRESS !== zeroAddress;

/**
 * The pools a swap may route through, or null where the app keeps its one fixed pool per coin (Ethereum and Sepolia:
 * each coin against DFiUSD at the 0.01% tier). On the local chain, exactly the pools the deployment record names,
 * where DFiUSD trades only against mUSDC and every other coin reaches it through mUSDC.
 */
export const RECORDED_SWAP_POOLS: PoolKey[] | null =
  envVar.chainId === hardhat.id ? (LOCAL_DEPLOYMENT?.swapVenue?.pools ?? []) : null;

/** The governance timelock, known only on the local chain, where the deployment record names it. */
export const TIMELOCK_ADDRESS: Address | null =
  envVar.chainId === hardhat.id ? (LOCAL_DEPLOYMENT?.timelock ?? null) : null;

/** Where scans of the DiversiFi contracts' logs start: the deploy's recorded block, else the first. */
export const DEPLOY_BLOCK: bigint = LOCAL_DEPLOYMENT?.deployBlock ?? 0n;

/**
 * The pool DFiUSD's price is read from: the one recorded pool that holds DFiUSD (against mUSDC, the coin the local
 * chain's pools are laid out around). Null where the record names none or several, and on Ethereum and Sepolia.
 * Recorded rather than discovered: anyone can open a pool at any price.
 */
export const DFIUSD_PRICE_POOL: PoolKey | null = (() => {
  const indexToken = LOCAL_DEPLOYMENT?.indexToken;
  const pools = (RECORDED_SWAP_POOLS ?? []).filter(
    (pool) => pool.currency0 === indexToken || pool.currency1 === indexToken
  );
  return pools.length === 1 ? pools[0] : null;
})();
