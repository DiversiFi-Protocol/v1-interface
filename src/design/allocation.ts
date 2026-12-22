import { hexToString, type Hex } from 'viem';

/**
 * One slice of an investments pie, for any vault: the on-chain standard is `IDFIVault.Allocation`, and this is its
 * shape on a page, with what a particular adapter knows beyond it as `details`.
 *
 * Plain version: one place a vault's money sits, how much of the total it is, and what it earns.
 */
export type AllocationSlice = {
  key: string;
  name: string;
  /** In the unit of `formatAmount`, which the page passes to the ring; undefined when it could not be read. */
  amount?: bigint;
  /** This slice's part of the total, as a fraction; undefined when its amount is. */
  share?: number;
  /** What the slice earns now, WAD, annual and compounding per second; undefined when it is not known. */
  rateWad?: bigint;
  rateKind: RateKind;
  status: SliceStatus;
  /** Whether the slice can pay withdrawals without waiting on a counterparty. */
  liquid: boolean;
  details: SliceDetail[];
};

/** `tag` marks a value that is not as good as it looks, such as `stale`. */
export type SliceDetail = { label: string; value: string; tip?: string; tag?: string };

export type RateKind = 'none' | 'contracted' | 'variable' | 'target';

/** `late` is `impaired` with the reason known: a borrower with a call past its deadline. */
export type SliceStatus = 'normal' | 'late' | 'impaired' | 'emergency';

/** `IDFIVault.Allocation`, as viem decodes it. */
export type ChainAllocation = {
  label: Hex;
  assets: bigint;
  aprWad: bigint;
  aprKind: number;
  liquid: boolean;
  status: number;
};

/** `IDFIVault.AprKind` and `IDFIVault.Status`, in their declared order. */
const RATE_KINDS: readonly RateKind[] = ['none', 'contracted', 'variable', 'target'];
const STATUSES: readonly SliceStatus[] = ['normal', 'impaired', 'emergency'];

/**
 * A `bytes32` label as text, without its padding; '' for a label of all zeros, such as a borrower's before it accepts
 * its terms. viem's `hexToString` trims the padding but keeps one zero byte of an all-zero value, which would draw as
 * a name with nothing in it.
 */
export const decodeAllocationLabel = (label: Hex) =>
  BigInt(label) === 0n ? '' : hexToString(label, { size: 32 });

/**
 * The slices of any vault's `IDFIVault.allocations`, each with its share of their sum. A vault's own page names them
 * from its labels.
 */
export const fromAllocations = (
  allocations: readonly ChainAllocation[],
  nameOf: (label: string) => string = (label) => label
): AllocationSlice[] => {
  const total = allocations.reduce((sum, allocation) => sum + allocation.assets, 0n);
  return allocations.map((allocation, index) => ({
    key: `${index}:${allocation.label}`,
    name: nameOf(decodeAllocationLabel(allocation.label)),
    amount: allocation.assets,
    // In parts per million, so the division stays in integers for any size of pool.
    share: total === 0n ? 0 : Number((allocation.assets * 1_000_000n) / total) / 1_000_000,
    rateWad: allocation.aprWad,
    rateKind: RATE_KINDS[allocation.aprKind] ?? 'none',
    status: STATUSES[allocation.status] ?? 'impaired',
    liquid: allocation.liquid,
    details: [],
  }));
};
