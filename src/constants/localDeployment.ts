import { type Address, getAddress, isAddress } from 'viem';
import { hardhat } from 'viem/chains';

import { envVar } from './environment';
import type { PoolKey } from './uniswap';

/**
 * Where DFiUSD lives on the local chain (31337), read from the deployment record the DiversiFi world's deploy writes
 * (`deployment.json`), passed in at build time as `VITE_LOCAL_DEPLOYMENT`, like the vault list in
 * `VITE_LOCAL_VAULTS`. Every local deploy gives the contracts fresh addresses, so they cannot be committed the way
 * mainnet's are. The reserve basket is not taken from the record: it is read from the reserve manager while the app
 * runs (`hooks/ReserveManager/useReserveAssets.ts`), because it can change on chain after the app was built.
 *
 * Plain version: the test chain's contract addresses change every time it is set up, so the setup script hands the
 * app its address list when the app is started.
 */

/**
 * The Uniswap contracts a wallet swaps through and the pools the deploy opened. The pools are recorded, never
 * discovered: anyone can open a pool at any price, so the app only routes through pools this record names.
 */
export type LocalSwapVenue = {
  quoter: Address;
  universalRouter: Address;
  permit2: Address;
  pools: PoolKey[];
};

/** One savings fund's contracts, as a deployment record names them. */
export type LocalSavingsFund = {
  savingsVault: Address;
  portfolioManager: Address;
  viewLens: Address;
  underlyingShareManager?: Address;
  /** The block the fund's deploy started at, where scans of its logs would start. */
  deploymentBlock: bigint;
};

export type LocalDeployment = {
  /** The governance timelock whose waiting changes the reserve page lists, or null on a record without one. */
  timelock: Address | null;
  /** The block the deploy started at, where scans of the contracts' logs start; 0 on a record without one. */
  deployBlock: bigint;
  /** The record's savings fund, or null on a record without a complete one. */
  savingsFund: LocalSavingsFund | null;
  /** The ReserveManagerV2 holding DFiUSD's reserve basket. */
  reserveManager: Address;
  /** DFiUSD itself, the index token. */
  indexToken: Address;
  /**
   * The MintBurnRouter every mint and redeem goes through, with a limit per coin and a deadline. Null on a record
   * without one, where the app offers no mint or redeem rather than calling the reserve manager without limits.
   */
  mintBurnRouter: Address | null;
  /** Null on a record without a complete venue, where the app offers no swap. */
  swapVenue: LocalSwapVenue | null;
};

const addressOrNull = (value: unknown): Address | null =>
  typeof value === 'string' && isAddress(value, { strict: false }) ? getAddress(value) : null;

const readPool = (value: unknown): PoolKey | null => {
  const pool = (value ?? {}) as Record<string, unknown>;
  const currency0 = addressOrNull(pool.currency0);
  const currency1 = addressOrNull(pool.currency1);
  const hooks = addressOrNull(pool.hooks);
  const { fee, tickSpacing } = pool;
  if (currency0 == null || currency1 == null || hooks == null) return null;
  if (typeof fee !== 'number' || !Number.isInteger(fee) || fee < 0) return null;
  if (typeof tickSpacing !== 'number' || !Number.isInteger(tickSpacing) || tickSpacing < 1)
    return null;
  return { currency0, currency1, fee, tickSpacing, hooks };
};

const readDeployBlock = ({ deployBlock }: Record<string, unknown>): bigint =>
  typeof deployBlock === 'number' && Number.isInteger(deployBlock) && deployBlock >= 0
    ? BigInt(deployBlock)
    : 0n;

/** The savings fund a record names: its vault, manager and view lens, all three or none. */
const readSavingsFund = (record: Record<string, unknown>): LocalSavingsFund | null => {
  const contracts = (record.contracts ?? {}) as Record<string, unknown>;
  const savingsVault = addressOrNull(contracts.savingsVault);
  const portfolioManager = addressOrNull(contracts.portfolioManager);
  const viewLens = addressOrNull(contracts.viewLens);
  if (savingsVault == null || portfolioManager == null || viewLens == null) return null;
  const helper = addressOrNull(contracts.underlyingShareManager);
  return {
    savingsVault,
    portfolioManager,
    viewLens,
    ...(helper != null ? { underlyingShareManager: helper } : {}),
    deploymentBlock: readDeployBlock(record),
  };
};

/**
 * Reads a deployment record in the shape the DiversiFi world's deploy writes:
 * `{ chainId, deployBlock?, contracts: { reserveManager, indexToken, mintBurnRouter?,
 * savingsVault?, portfolioManager?, timelock?, viewLens?, underlyingShareManager? }, swapVenue?: { quoter, universalRouter,
 * permit2, pools: { <name>: { currency0, currency1, fee, tickSpacing, hooks } } } }`.
 *
 * Throws when the record is for another chain or lacks the reserve manager or DFiUSD, which every DFiUSD screen
 * needs. A swap venue missing any of its three contracts is left out whole, because a quote it cannot send or an
 * approval to nobody is worse than no swap; a pool that does not read is left out alone.
 */
export const parseLocalDeployment = (parsed: unknown): LocalDeployment => {
  const record = (parsed ?? {}) as Record<string, unknown>;
  if (record.chainId != null && record.chainId !== hardhat.id) {
    throw new Error(
      `The deployment record is for chain ${String(record.chainId)}, not the local chain.`
    );
  }
  const contracts = (record.contracts ?? {}) as Record<string, unknown>;
  const reserveManager = addressOrNull(contracts.reserveManager);
  const indexToken = addressOrNull(contracts.indexToken);
  if (reserveManager == null || indexToken == null) {
    throw new Error('The deployment record does not name the reserve manager and DFiUSD.');
  }

  const venue = (record.swapVenue ?? {}) as Record<string, unknown>;
  const quoter = addressOrNull(venue.quoter);
  const universalRouter = addressOrNull(venue.universalRouter);
  const permit2 = addressOrNull(venue.permit2);
  const pools = Object.values((venue.pools ?? {}) as Record<string, unknown>)
    .map(readPool)
    .filter((pool): pool is PoolKey => pool != null);

  return {
    savingsFund: readSavingsFund(record),
    timelock: addressOrNull(contracts.timelock),
    deployBlock: readDeployBlock(record),
    reserveManager,
    indexToken,
    mintBurnRouter: addressOrNull(contracts.mintBurnRouter),
    swapVenue:
      quoter != null && universalRouter != null && permit2 != null
        ? { quoter, universalRouter, permit2, pools }
        : null,
  };
};

const readLocalDeployment = (): LocalDeployment | null => {
  if (envVar.chainId !== hardhat.id) return null;
  const text = envVar.localDeploymentRecord;
  if (text == null) return null;
  try {
    return parseLocalDeployment(JSON.parse(text));
  } catch (error) {
    console.warn(
      'VITE_LOCAL_DEPLOYMENT is not a usable deployment record, so DFiUSD is not shown.',
      error
    );
    return null;
  }
};

/** The local chain's deployment record, or null on every other network and on a local build without one. */
export const LOCAL_DEPLOYMENT: LocalDeployment | null = readLocalDeployment();

/**
 * The funds after the record's own: `VITE_LOCAL_EXTRA_FUND_RECORDS`, a JSON array of further deployment records
 * (the devnet's `deployment.unleveraged.json`), each adding its savings fund on the same reserve manager. A record
 * for another reserve manager or without a complete fund is left out with a warning.
 */
const readExtraFunds = (primary: LocalDeployment | null): LocalSavingsFund[] => {
  const text = envVar.localExtraFundRecords;
  if (primary == null || text == null) return [];
  try {
    const records: unknown = JSON.parse(text);
    if (!Array.isArray(records)) throw new Error('Not an array of deployment records.');
    return records.flatMap((record: unknown) => {
      const parsed = parseLocalDeployment(record);
      if (parsed.reserveManager !== primary.reserveManager || parsed.savingsFund == null) {
        console.warn('An extra fund record names no fund on this reserve manager.', record);
        return [];
      }
      return [parsed.savingsFund];
    });
  } catch (error) {
    console.warn('VITE_LOCAL_EXTRA_FUND_RECORDS is not usable, so no extra fund is listed.', error);
    return [];
  }
};

/** Every savings fund on the local chain, the record's own first; empty everywhere else. */
export const LOCAL_SAVINGS_FUNDS: LocalSavingsFund[] =
  LOCAL_DEPLOYMENT?.savingsFund == null
    ? []
    : [LOCAL_DEPLOYMENT.savingsFund, ...readExtraFunds(LOCAL_DEPLOYMENT)];
