import { formatUnits } from 'viem';

import { DECIMAL_SCALE } from '@/constants/tokens';

import { formatNumber } from '@/lib/numbers';

/**
 * An asset's distance from its target, in percentage points, signed. The sign is taken from the rounded figure, so a
 * gap too small to show reads +0.00, never minus zero.
 */
export const formatDriftVsTarget = (driftPoints: number) => {
  const magnitude = Math.abs(driftPoints).toFixed(2);
  const isBelowTarget = driftPoints < 0 && Number(magnitude) > 0;
  return `${isBelowTarget ? '-' : '+'}${magnitude}`;
};

/** Below this many percentage points a drift prints as 0.00, so it is shown to more digits. */
export const SMALLEST_TWO_DECIMAL_POINTS = 0.005;

/** A difference of two shares in percentage points, signed, keeping two digits of one too small for two decimals. */
export const formatPoints = (difference: number) => {
  const points = difference * 100;
  const magnitude = Math.abs(points);
  const sign = points < 0 ? '-' : '+';
  if (magnitude === 0) return '+0.00 pts';
  if (magnitude >= SMALLEST_TWO_DECIMAL_POINTS) return `${sign}${magnitude.toFixed(2)} pts`;
  return `${sign}${magnitude.toPrecision(2)} pts`;
};

/** A length of time still to wait: "about 25 minutes", "about 18 hours", "about 3 days". */
export const describeWait = (seconds: number): string => {
  if (seconds <= 0) return 'any moment now';
  if (seconds < 60) return 'under a minute';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `about ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.max(1, Math.round(seconds / 3600));
  if (hours < 48) return `about ${hours} hour${hours === 1 ? '' : 's'}`;
  return `about ${Math.round(seconds / 86_400)} days`;
};

/** A timelock's delay as an exact length of time: "10 minutes", "24 hours", "2 days". */
export const describeDelay = (seconds: bigint) => {
  const units: [bigint, string][] = [
    [86_400n, 'day'],
    [3_600n, 'hour'],
    [60n, 'minute'],
    [1n, 'second'],
  ];
  for (const [size, name] of units) {
    // Hours up to two days read better than days: "24 hours", "36 hours", then "2 days".
    if (name === 'day' && seconds < 2n * 86_400n) continue;
    if (seconds >= size && seconds % size === 0n) {
      const count = seconds / size;
      return `${count.toString()} ${name}${count === 1n ? '' : 's'}`;
    }
  }
  return `${seconds.toString()} seconds`;
};

/** A holding in the reserve's 18-decimal scale, to the cent. */
export const heldAmount = (heldScaled: bigint | undefined) =>
  heldScaled == null
    ? '-'
    : formatNumber({
        value: formatUnits(heldScaled, DECIMAL_SCALE),
        options: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      });
