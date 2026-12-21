import { BigNumber } from 'bignumber.js';

export type BigNumberish = BigNumber | string | number;
export type LocaleSeparators = { group?: string; decimal?: string };

export const BIG_NUMBERS = {
  ZERO: new BigNumber(0),
  ONE: new BigNumber(1),
};

export const MustBigNumber = (amount?: BigNumberish | null): BigNumber =>
  new BigNumber(amount || 0);

const GROUPED_FORMAT = { decimalSeparator: '.', groupSeparator: ',', groupSize: 3 } as const;

/**
 * A dollar amount someone holds, or a fund's value, to the cent and rounded down: "$1,234.56". Rounded down so the
 * screen never shows more than is there, and the same way everywhere, so one amount never reads a cent apart in two
 * places.
 */
export const formatDollarsHeld = (value: BigNumberish | null | undefined) => {
  if (value == null) return '-';
  const amount = MustBigNumber(value);
  const digits = amount.abs().toFormat(2, BigNumber.ROUND_DOWN, GROUPED_FORMAT);
  return amount.isNegative() && digits !== '0.00' ? `-$${digits}` : `$${digits}`;
};

type FormatNumberType = 'compact' | 'fiat' | 'number' | 'compact-fiat' | 'percent';

export function formatNumber({
  value,
  type = 'number',
  options,
}: {
  value?: BigNumberish | null;
  type?: FormatNumberType;
  options?: Intl.NumberFormatOptions;
}) {
  if (value == null) return '-';

  const numValue = MustBigNumber(value).toNumber();

  const baseOptions: Intl.NumberFormatOptions = {
    compact: { notation: 'compact' as const },
    'compact-fiat': { notation: 'compact' as const, style: 'currency' as const, currency: 'USD' },
    fiat: { style: 'currency' as const, currency: 'USD' },
    number: {},
    percent: { style: 'percent' as const },
  }[type];

  const formatter = Intl.NumberFormat('en', { ...baseOptions, ...options });
  return formatter.format(numValue);
}

/**
 * Splits a USD amount into the currency-prefixed whole part and its two cent
 * digits, so callers can render the cents at a smaller, de-emphasised size.
 *
 * Returns null when there is no value to show, so an unavailable read renders
 * as the unavailable placeholder rather than as $0.00. A genuine zero still
 * formats normally.
 */
export function formatFiatParts(
  value?: BigNumberish | null
): { whole: string; cents: string } | null {
  if (value == null) return null;

  const [whole, cents = '00'] = formatNumber({
    value,
    type: 'fiat',
    options: { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 },
  }).split('.');

  return { whole, cents };
}
