import { BigNumber } from 'bignumber.js';

export type BigNumberish = BigNumber | string | number;
export type LocaleSeparators = { group?: string; decimal?: string };

export const BIG_NUMBERS = {
  ZERO: new BigNumber(0),
  ONE: new BigNumber(1),
};

export const MustBigNumber = (amount?: BigNumberish | null): BigNumber =>
  new BigNumber(amount || 0);

/** Which way a figure is rounded to the decimals it is shown with. */
export type AmountRounding = 'down' | 'up' | 'nearest';

const BIG_NUMBER_ROUNDING: Record<AmountRounding, BigNumber.RoundingMode> = {
  down: BigNumber.ROUND_DOWN,
  up: BigNumber.ROUND_UP,
  nearest: BigNumber.ROUND_HALF_UP,
};

const GROUPED_FORMAT = { decimalSeparator: '.', groupSeparator: ',', groupSize: 3 } as const;

/** The most decimals a token amount is ever shown with, which is the most any token here has. */
const MOST_DECIMALS_SHOWN = 18;

/**
 * How many decimals a nonzero amount under one needs to show `significantDigits` of its digits:
 * at least `fractionDigits`, and never more than `MOST_DECIMALS_SHOWN`.
 *
 * Amounts smaller than the usual four decimals used to print as 0.0000 - a deposit fee that was
 * charged, a ticket that existed, a coin a mint pulled - which reads as nothing at all. Amounts
 * just above that printed with one digit left: an exit that paid 0.000999 DFiUSD was quoted
 * 0.0009, a tenth less than arrived. Two significant digits rounded down still read up to a tenth
 * low (0.000109 shows as 0.00010), so a figure the chain moves exactly and someone checks against
 * their wallet is shown with `formatExactTokenAmount` instead.
 */
const decimalsToShow = (value: BigNumber, fractionDigits: number, significantDigits = 2) => {
  const magnitude = value.abs();
  if (magnitude.isZero() || magnitude.gte(1)) return fractionDigits;
  // 0.000000246 has its first significant digit at the 7th decimal; show it and the ones after.
  const firstSignificantDecimal = -Math.floor(Math.log10(magnitude.toNumber()));
  return Math.min(
    Math.max(fractionDigits, firstSignificantDecimal + significantDigits - 1),
    MOST_DECIMALS_SHOWN
  );
};

/**
 * A token amount for a list of amounts: grouped, and always to the same number of decimals, so
 * "5.4460" does not print as "5.446" beside "3.7024", and a typed "1000" does not print as "+1000"
 * beside "-400.4004". Rounded from the exact decimal string, never through a float.
 *
 * `fractionDigits` is four by default; pass fewer for a token with fewer decimals of its own, so
 * a two-decimal token is not shown with precision it does not have.
 *
 * A nonzero amount under one is shown to at least its first two significant digits (more with
 * `significantDigits`), rather than as 0.0000 or as one digit that is a tenth off. `rounding` says
 * which way the last digit goes: `down` for what someone receives or holds, so the screen never
 * promises more than arrives, and `up` for what they pay, so it never shows less than leaves. A
 * tiny exit once showed 0.0001 DFiUSD for 0.00006 because it was rounded to the nearest.
 *
 * It has no default: a default of `nearest` let the Sell drawer show a balance of 39.013853
 * shares as "You hold: 39.0139" without anyone choosing that, a figure the drawer then refused as
 * more than the wallet holds (fuzz finding M2-6).
 *
 * Plain version: small amounts show their real digits instead of zeros, and amounts you get are
 * never rounded up.
 */
export const formatTokenAmount = (
  amount: BigNumberish,
  fractionDigits = 4,
  { rounding, significantDigits = 2 }: { rounding: AmountRounding; significantDigits?: number }
) => {
  const value = MustBigNumber(amount);
  return value.toFormat(
    decimalsToShow(value, fractionDigits, significantDigits),
    BIG_NUMBER_ROUNDING[rounding],
    GROUPED_FORMAT
  );
};

/**
 * A token amount shown to its last unit: every digit the token's decimals carry, grouped, with
 * trailing zeros trimmed but never below `minimumFractionDigits` (four by default, or the token's
 * own decimals when it has fewer), so a whole amount still reads "10.0000" in a column of figures.
 *
 * For a figure the chain will move exactly, such as what an in-kind exit hands over: rounding it
 * for display made a column of small amounts add up to several percent less than arrived, because
 * each row lost its later digits (0.000119 shown as 0.00011).
 *
 * Plain version: this shows the exact number of coins, with no digits cut off, so the screen and
 * the wallet agree to the last digit.
 */
export const formatExactTokenAmount = (
  units: bigint,
  decimals: number,
  minimumFractionDigits = Math.min(4, decimals)
) => {
  const value = new BigNumber(units.toString()).shiftedBy(-decimals);
  const exactFractionDigits = Math.max(value.decimalPlaces() ?? 0, minimumFractionDigits);
  return value.toFormat(exactFractionDigits, BigNumber.ROUND_DOWN, GROUPED_FORMAT);
};

/**
 * A token amount for a summary or a drawer line: four decimals, or the token's own decimals when it
 * has fewer, and a nonzero amount under one to at least four significant digits, so 974.680744...
 * shares read "974.6807" and 0.000119 reads "0.0001190" rather than a tenth off.
 *
 * `rounding` has no default, because the direction is what keeps a rounded figure honest: `down`
 * for what someone receives, holds or is guaranteed at least (a minimum out), `up` for what they
 * pay or must hold (a repayment, a shortfall). The exact figure stays one hover, focus or tap away
 * (`TokenAmount`), which replaced printing every digit of an 18-decimal token in every drawer
 * (Stephen's pick UX-1, 2026-10-21).
 *
 * Plain version: amounts show four decimals, rounded the way that never flatters, and the full
 * number is there when you point at it.
 */
export const formatRoundedTokenAmount = (
  units: bigint,
  decimals: number,
  rounding: AmountRounding
) =>
  formatTokenAmount(new BigNumber(units.toString()).shiftedBy(-decimals), Math.min(4, decimals), {
    rounding,
    significantDigits: 4,
  });

/**
 * An amount of a token someone holds or can spend, from its raw units: four decimals at most,
 * rounded down, so a balance never reads as more than it is ("625.9733" for 625.97336...). Every
 * place that shows a balance uses it, the drawers' and forms' balance lines included, so one
 * balance reads the same everywhere (fuzz findings N3-20, M2-6), and an amount field under it
 * reads the balance as shown as all of it (`amountAgainstHeld`).
 */
export const formatHeldAmount = (units: bigint, decimals: number) =>
  formatTokenAmount(new BigNumber(units.toString()).shiftedBy(-decimals), Math.min(4, decimals), {
    rounding: 'down',
  });

/**
 * `formatHeldAmount` for a balance read as a decimal string of whole tokens, or a dash when it did
 * not read. An unread balance printed as 0.0000 reads as an empty wallet.
 *
 * The reserve forms and tables keep their balances as decimal strings, so this is the same rule
 * for them: it used to round to two decimals, so a DFiUSD balance read 8.45 on the Burn form and
 * 8.4513 on My money.
 *
 * Plain version: the balance shown is never more than you really have, and reads the same on
 * every page.
 */
export const formatWalletBalance = (balance: string | undefined, decimals: number) =>
  balance == null
    ? '-'
    : formatHeldAmount(
        BigInt(
          MustBigNumber(balance).shiftedBy(decimals).integerValue(BigNumber.ROUND_DOWN).toFixed()
        ),
        decimals
      );

/**
 * A dollar amount someone holds, or a fund's value, to the cent, rounded down: "$1,234.56".
 *
 * One rule for every savings figure that is also shown elsewhere on the page, so the same amount
 * never reads a cent apart in two places (fuzz findings A2-5, L03-4, L12-6): the position card's
 * ticking balance shows its cents cut off, never rounded, and a fund card that rounded to the
 * nearest cent showed $2,561.84 beside a balance of $2,561.83. Rounded down for the same reason a
 * wallet balance is: the screen never shows more than is there.
 *
 * Plain version: a dollar amount you hold, with any fraction of a cent dropped, the same way
 * everywhere it appears.
 */
export const formatDollarsHeld = (value: BigNumberish | null | undefined) => {
  if (value == null) return '-';
  const amount = MustBigNumber(value);
  const digits = amount.abs().toFormat(2, BigNumber.ROUND_DOWN, GROUPED_FORMAT);
  return amount.isNegative() && digits !== '0.00' ? `-$${digits}` : `$${digits}`;
};

/**
 * A dollar amount paid or to be paid, cut to the cent like `formatDollarsHeld`, except that a
 * positive amount under a cent reads "under $0.01": a payout that moved real coins is never shown
 * as $0.00 (fuzz finding M2-24).
 *
 * Plain version: a tiny payment says it was less than a cent, not zero.
 */
export const formatDollarsPaid = (value: BigNumberish | null | undefined) => {
  if (value == null) return '-';
  const amount = MustBigNumber(value);
  return amount.gt(0) && amount.lt(0.01) ? 'under $0.01' : formatDollarsHeld(value);
};

/**
 * A gain or loss in dollars, to the nearest cent (fuzz finding N3-41): a result, not a balance,
 * so a loss is not cut toward zero (-3.907 reads -$3.91, where `formatDollarsHeld` read -$3.90).
 *
 * Plain version: what you made or lost, rounded to the closest cent either way.
 */
export const formatDollarsResult = (value: BigNumberish | null | undefined) => {
  if (value == null) return '-';
  const amount = MustBigNumber(value);
  const digits = amount.abs().toFormat(2, BigNumber.ROUND_HALF_UP, GROUPED_FORMAT);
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

/** A rate held in basis points, as a percent to two decimals: 25 is "0.25%". */
export const formatBpsAsPercent = (bps: number) =>
  formatNumber({
    value: bps / 10_000,
    type: 'percent',
    options: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  });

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

/**
 * A Q96 fixed-point value as a plain number.
 *
 * Q96 means the contracts store `value * 2**96` as an integer, which keeps fractions
 * exact on chain where there are no decimals. Nothing outside the contracts should ever
 * see one: a Q96 rate printed raw is a seventy-thousand-trillion-times-too-large number
 * that still looks like a price.
 *
 * Plain english: the contracts write fractions as very large whole numbers. This turns
 * one back into the fraction it stands for.
 *
 * Converted through the integer and fractional halves separately rather than by dividing
 * one `Number(...)` by another. A Q96 rate above about 2**53 loses its low bits in the
 * first conversion, which is a whole share's worth of price on a large enough vault.
 * Undefined in, undefined out, so an unread rate stays unread rather than becoming zero.
 */
export const q96ToNumber = (valueQ96: bigint | undefined): number | undefined => {
  if (valueQ96 == null) return undefined;
  const Q96 = 1n << 96n;
  const wholePart = valueQ96 / Q96;
  const remainder = valueQ96 % Q96;
  return Number(wholePart) + Number(remainder) / Number(Q96);
};
