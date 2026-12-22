import { type Address, getAddress, isAddress } from 'viem';
import { hardhat, mainnet, sepolia } from 'viem/chains';

import { chainId } from './chain';
import { envVar } from './environment';

/**
 * The vaults listed in the app's Vaults section: vault products beside DFiUSD, each read from the chain. Ported from
 * v2-interface's `constants/miscVaults.ts`; docs/reference/vaults.md owns the list's rules.
 *
 * Plain version: the list of vaults the app shows, written down per network, with everything else read from the
 * blockchain.
 */

/**
 * How a vault is entered and left, which decides the adapter the app reads and sends through. There is one adapter
 * per kind and never one per vault; a vault of a new shape gets a new kind.
 *
 * - `erc4626`: deposit and redeem at once (ERC-4626, or a synchronous ERC-7575 vault).
 * - `erc7540`: deposits and redemptions are requested, settled by the vault, then claimed (ERC-7540). The app drives
 *   both sides as requests.
 * - `queued-withdrawal`: deposit at once and queue a withdrawal that is paid later (stRAIL).
 * - `usd-prime`: the USD Prime Vault. Every deposit and withdrawal is an ERC-7540 request the operator settles, with a
 *   maximum fee on each. A whitelisted wallet requests at the core vault; every other wallet requests at the deposit
 *   or withdrawal screening contract, which the operator screens first. Claims always happen at the core vault.
 */
export const VAULT_KINDS = ['erc4626', 'erc7540', 'queued-withdrawal', 'usd-prime'] as const;
export type VaultKind = (typeof VAULT_KINDS)[number];

const isVaultKind = (kind: unknown): kind is VaultKind =>
  typeof kind === 'string' && (VAULT_KINDS as readonly string[]).includes(kind);

/**
 * One listed vault. Only what the chain cannot say is written here: where the vault is, how it is entered and left,
 * and a reviewed description of what it invests in and how it can lose money. Its name, symbol, asset, decimals and
 * every figure are read from the chain.
 */
export type VaultEntry = {
  address: Address;
  kind: VaultKind;
  description: string;
  /** An optional page about the product, always an http(s) address. */
  link?: string;
  /**
   * Optional: how long after a request is made we estimate the vault settles it, in whole seconds. The standard has no
   * settlement time, so this is our number, and the page always calls it our estimate, never a promise. Only the
   * request kinds (`erc7540`, `usd-prime`) have one.
   */
  estimatedReadySeconds?: number;
  /**
   * A `usd-prime` vault's deposit and withdrawal screening contracts, required there. The core vault keeps no list of
   * them, so the list names them, and the page checks on chain that each one's `core()` is this vault and that the
   * vault whitelists it before it routes anything through it.
   */
  depositScreener?: Address;
  withdrawalScreener?: Address;
  /**
   * Optional, `usd-prime` only: the vault's read-only lens, which quotes a deposit's fee, says what is ahead of a
   * request in the vault's queues and projects the rate. Without one the page cannot quote or send a deposit request,
   * shows no queue position and shows the measured rate.
   */
  lens?: Address;
};

export type VaultList = {
  vaults: VaultEntry[];
  /** Entries left out, each with the reason, so a bad entry is reported and never shown half-read. */
  skipped: { position: number; reason: string }[];
};

const isWebLink = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
};

/**
 * Reads a vault list in the shared shape `{ "vaults": [ { "address", "kind", "description", "link?",
 * "estimatedReadySeconds?", "depositScreener?", "withdrawalScreener?", "lens?" } ] }`, which dfi-vaults'
 * `script/usd-prime-devnet.sh` writes for a local chain.
 *
 * An entry is left out, with its reason, when its address is not an address, its kind has no adapter in this app, its
 * description is missing, it is a `usd-prime` vault that does not name both screening contracts, or it repeats an
 * address already listed. A link that is not an http(s) address, a ready estimate that is not a whole number of
 * seconds above zero or sits on a kind with no requests, and screening contracts or a lens named on any kind but
 * `usd-prime`, or a lens that is not an address, are dropped and the entry kept. A list not in this shape at all throws.
 */
export const parseVaultList = (parsed: unknown): VaultList => {
  const vaults = (parsed as { vaults?: unknown } | null)?.vaults;
  if (!Array.isArray(vaults)) throw new Error('The vault list has no "vaults" array.');

  const list: VaultList = { vaults: [], skipped: [] };
  const seenAddresses = new Set<string>();
  vaults.forEach((rawEntry: unknown, position) => {
    const candidate = (rawEntry ?? {}) as Record<string, unknown>;
    const {
      address,
      kind,
      description,
      link,
      estimatedReadySeconds,
      depositScreener,
      withdrawalScreener,
      lens,
    } = candidate;
    if (typeof address !== 'string' || !isAddress(address, { strict: false })) {
      list.skipped.push({ position, reason: 'its address is not an address' });
      return;
    }
    if (!isVaultKind(kind)) {
      list.skipped.push({
        position,
        reason: `this app has no adapter for its kind (${String(kind)})`,
      });
      return;
    }
    if (typeof description !== 'string' || description.trim() === '') {
      list.skipped.push({ position, reason: 'it has no description' });
      return;
    }
    const isContractAddress = (value: unknown): value is string =>
      typeof value === 'string' && isAddress(value, { strict: false });
    const screeners =
      isContractAddress(depositScreener) && isContractAddress(withdrawalScreener)
        ? {
            depositScreener: getAddress(depositScreener),
            withdrawalScreener: getAddress(withdrawalScreener),
          }
        : undefined;
    if (kind === 'usd-prime' && screeners == null) {
      list.skipped.push({ position, reason: 'it does not name both of its screening contracts' });
      return;
    }
    const checksummed = getAddress(address);
    if (seenAddresses.has(checksummed.toLowerCase())) {
      list.skipped.push({ position, reason: 'it repeats a vault listed before it' });
      return;
    }
    seenAddresses.add(checksummed.toLowerCase());
    list.vaults.push({
      address: checksummed,
      kind,
      description: description.trim(),
      ...(typeof link === 'string' && isWebLink(link) ? { link } : {}),
      ...((kind === 'erc7540' || kind === 'usd-prime') &&
      typeof estimatedReadySeconds === 'number' &&
      Number.isSafeInteger(estimatedReadySeconds) &&
      estimatedReadySeconds > 0
        ? { estimatedReadySeconds }
        : {}),
      ...(kind === 'usd-prime' ? screeners : {}),
      ...(kind === 'usd-prime' && isContractAddress(lens) ? { lens: getAddress(lens) } : {}),
    });
  });
  return list;
};

/**
 * The vault list of each public network. Each entry's description is reviewed text: what the vault invests in and
 * how it can lose money. Empty until a product launches on that network, and an empty list hides the whole Vaults
 * section (its nav entries and its routes).
 */
const VAULTS_BY_PUBLIC_CHAIN: Record<typeof mainnet.id | typeof sepolia.id, VaultEntry[]> = {
  [mainnet.id]: [
    // The USD Prime Vault. Each address is copied from dfi-vaults' mainnet deployment record,
    // `deployments/usd-prime-1.json`: its `core`, `depositScreener`, `withdrawalScreener` and `lens`.
    {
      address: '0xDF1114D093e5998EA4141ff755f8eF237aC4A48c',
      kind: 'usd-prime',
      description:
        'Lends USDC to real-world borrowers chosen by DiversiFi and keeps the rest in Aave v3. A borrower that does not repay, or a loss at Aave, lowers the share value.',
      depositScreener: '0xF808f463aa0F7c0C13A2eccA6AC8E1448C62f1e8',
      withdrawalScreener: '0xE6a2aF45d10cD7a24F128F065bDD290125D7a781',
      lens: '0xF4C73145F6bAcb9FAEcc728bc650B9EAd76F8886',
    },
  ],
  [sepolia.id]: [],
};

/**
 * The local chain's list, from `VITE_LOCAL_VAULTS` (the JSON list the local deploy writes), fixed when the app is
 * built like every other address. A list that does not parse is reported and read as empty.
 */
const readLocalVaultList = (): VaultEntry[] => {
  const text = envVar.localVaultList;
  if (text == null) return [];
  try {
    const list = parseVaultList(JSON.parse(text));
    for (const { position, reason } of list.skipped) {
      console.warn(`The vault list's entry ${position} is left out: ${reason}.`);
    }
    return list.vaults;
  } catch (error) {
    console.warn('VITE_LOCAL_VAULTS is not a vault list, so no vaults are listed.', error);
    return [];
  }
};

/** The vaults listed on this app's network. */
export const LISTED_VAULTS: VaultEntry[] =
  chainId === hardhat.id ? readLocalVaultList() : VAULTS_BY_PUBLIC_CHAIN[chainId];

/** The USD Prime vault, where this network lists one: the side menu's USD Prime entry opens its page. */
export const USD_PRIME_VAULT = LISTED_VAULTS.find((vault) => vault.kind === 'usd-prime');

/** Whether the Vaults section exists at all on this network: its nav entries and its routes. */
export const VAULTS_SECTION_SHOWN = LISTED_VAULTS.length > 0;

/**
 * The vault page the side menu's vaults entry and `/vaults` open: USD Prime's, or the first listed vault's where USD
 * Prime is not listed; undefined only where the section is not shown.
 */
export const MENU_VAULT = USD_PRIME_VAULT ?? LISTED_VAULTS[0];
