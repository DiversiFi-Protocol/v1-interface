import type { Address } from 'viem';

import { BACKED_TOKEN, SUPPORTED_RESERVE_ASSETS } from '@/constants/tokens';

import { describeRecordedLength } from '@/lib/vaults/amounts';
import type { MeasuredRate } from '@/lib/vaults/history';

/**
 * Whether the app has a real dollar price for a vault's asset: DFiUSD and the coins in its reserve basket, each at
 * exactly $1. Every other asset has no price here, so a vault holding it is shown in its own units only and never as
 * dollars. Ported from v2-interface's `useDollarPrice`.
 *
 * Plain version: the app shows a dollar figure only for the dollar coins it already works with.
 */
export const isDollarAsset = (asset: Address | undefined) => {
  if (asset == null) return false;
  const key = asset.toLowerCase();
  return (
    key === BACKED_TOKEN.address.toLowerCase() ||
    SUPPORTED_RESERVE_ASSETS.some(({ address }) => address.toLowerCase() === key)
  );
};

const DAY_SECONDS = 24 * 60 * 60;

/** A measured rate as the card says it, with the window it was measured over. */
export const describeRate = (rate: MeasuredRate | undefined, isError: boolean) => {
  if (rate == null) {
    return isError
      ? {
          value: 'Could not measure',
          detail: 'The reads it is measured from did not land. It is tried again in a few minutes.',
        }
      : { value: 'Measuring…', detail: undefined };
  }
  if (rate.status === 'no-history') {
    return { value: 'Not measurable here', detail: 'Not enough price history to measure a rate.' };
  }
  if (rate.status === 'too-new') {
    return {
      value: 'Not measurable yet',
      detail: `Its share price history is ${rate.historyIsAtMost ? 'at most ' : ''}${describeRecordedLength(rate.historySeconds)} long, and a rate is measured over at least 7 days.`,
    };
  }
  return {
    value: `${(rate.yearlyRate * 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% a year`,
    detail: `One share’s growth over the last ${Math.round(rate.windowSeconds / DAY_SECONDS)} days, as a yearly rate.`,
  };
};
