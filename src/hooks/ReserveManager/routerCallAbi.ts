import type { Abi } from 'viem';

import { indexTokenAbi } from '@/abi/indexToken';
import { mintBurnRouterAbi } from '@/abi/mintBurnRouter';
import { reserveManagerAbi } from '@/abi/reserveManager';

type AbiError = Extract<Abi[number], { type: 'error' }>;

/**
 * Every custom error a mint or burn this app sends can revert with, not only the router's.
 *
 * Both go through the mint and burn router (`MINT_BURN_ROUTER_ADDRESS`), which pulls each basket
 * coin or the DFiUSD from the wallet, calls the reserve manager, and checks the limits and the
 * deadline itself. A refusal from beneath it bubbles out unchanged: the reserve manager's own
 * (`MintingDisabled`, `MintTooSmall`, `MaxReservesLimit`, `InsufficientReserves`), and a token's,
 * where a short allowance or balance arrives as OpenZeppelin's `ERC20InsufficientAllowance` or
 * `ERC20InsufficientBalance` and a frozen account as DFiUSD's `AccountFrozen`. The index token's
 * ABI carries the token errors. viem decodes a revert only against the ABI the call was made with,
 * so with the router's ABI alone those reached the holder as a raw selector, and the plain-English
 * sentences written for them could never be shown.
 *
 * Errors are matched by signature, which is what their selector is derived from, so one the router
 * already declares is not repeated.
 *
 * Plain version: minting and burning go through the router, then the reserve manager, then the
 * tokens, and any of them can say no. This lists all of their "no" messages, so the app can tell
 * you which one it was.
 */
const errorsBeneathTheRouter: Abi = (() => {
  const signatureOf = (entry: AbiError) =>
    `${entry.name}(${entry.inputs.map((input) => input.type).join(',')})`;
  const errorsOf = (abi: Abi) => abi.filter((entry): entry is AbiError => entry.type === 'error');
  const declared = new Set(errorsOf(mintBurnRouterAbi).map(signatureOf));
  const beneath: AbiError[] = [];
  for (const entry of [...errorsOf(reserveManagerAbi), ...errorsOf(indexTokenAbi)]) {
    const signature = signatureOf(entry);
    if (declared.has(signature)) continue;
    declared.add(signature);
    beneath.push(entry);
  }
  return beneath;
})();

/**
 * The router's ABI with those errors appended. Typed as the router's, which is what every function
 * lookup and argument check reads; the appended entries are errors only.
 */
export const routerCallAbi = [
  ...mintBurnRouterAbi,
  ...errorsBeneathTheRouter,
] as unknown as typeof mintBurnRouterAbi;
