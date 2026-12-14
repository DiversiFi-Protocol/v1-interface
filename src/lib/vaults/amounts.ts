import { BigNumber } from 'bignumber.js';

/**
 * How the Vaults section prints and reads token amounts, ported from v2-interface (`lib/numbers.ts` and
 * `lib/amountInput.ts`) so the USD Prime forms behave exactly as reviewed there. Every amount is worked from the
 * exact decimal string, never through a float.
 *
 * Plain version: amounts are shown with two decimals (one share's value with four, or six on USD Prime's page),
 * rounded the way that never flatters, and what you type is either read as exactly that number or refused with a
 * reason.
 */

export type AmountRounding = 'down' | 'up' | 'nearest';

const BIG_NUMBER_ROUNDING: Record<AmountRounding, BigNumber.RoundingMode> = {
  down: BigNumber.ROUND_DOWN,
  up: BigNumber.ROUND_UP,
  nearest: BigNumber.ROUND_HALF_UP,
};

const GROUPED_FORMAT = { decimalSeparator: '.', groupSeparator: ',', groupSize: 3 } as const;

/** How many decimals the Vaults pages show an amount with: two, so every figure reads like money. */
const SHOWN_DECIMALS = 2;

/** One share's value keeps four decimals, so its slow growth stays visible. */
const SHARE_PRICE_DECIMALS = 4;

/**
 * USD Prime's share value keeps six decimals, all of USDC's: a day's interest moves it in the fifth or sixth decimal,
 * which four decimals cut off (1.000196 read 1.0001).
 */
export const USD_PRIME_SHARE_PRICE_DECIMALS = 6;

/** The most decimals a token amount is ever shown with. */
const MOST_DECIMALS_SHOWN = 18;

/**
 * How many decimals a nonzero amount under one needs to show `significantDigits` of its digits: at least
 * `fractionDigits`, so a nonzero amount too small for the decimals shown never prints as 0.00.
 */
const decimalsToShow = (value: BigNumber, fractionDigits: number, significantDigits = 2) => {
  const magnitude = value.abs();
  if (magnitude.isZero() || magnitude.gte(1)) return fractionDigits;
  const firstSignificantDecimal = -Math.floor(Math.log10(magnitude.toNumber()));
  return Math.min(
    Math.max(fractionDigits, firstSignificantDecimal + significantDigits - 1),
    MOST_DECIMALS_SHOWN
  );
};

/** A token amount, grouped and always to the same number of decimals ("1,200.00"). */
export const formatTokenAmount = (
  amount: BigNumber.Value,
  fractionDigits: number,
  { rounding }: { rounding: AmountRounding }
) => {
  const value = new BigNumber(amount);
  return value.toFormat(
    decimalsToShow(value, fractionDigits),
    BIG_NUMBER_ROUNDING[rounding],
    GROUPED_FORMAT
  );
};

/** A token amount shown to its last unit, trailing zeros trimmed but never below two decimals. */
export const formatExactTokenAmount = (
  units: bigint,
  decimals: number,
  minimumFractionDigits = Math.min(SHOWN_DECIMALS, decimals)
) => {
  const value = new BigNumber(units.toString()).shiftedBy(-decimals);
  const exactFractionDigits = Math.max(value.decimalPlaces() ?? 0, minimumFractionDigits);
  return value.toFormat(exactFractionDigits, BigNumber.ROUND_DOWN, GROUPED_FORMAT);
};

/** An amount someone holds or can spend: two decimals, rounded down, so a balance never reads as more. */
export const formatHeldAmount = (units: bigint, decimals: number) =>
  formatTokenAmount(
    new BigNumber(units.toString()).shiftedBy(-decimals),
    Math.min(SHOWN_DECIMALS, decimals),
    { rounding: 'down' }
  );

/**
 * An amount of a vault's asset or shares in that token's own units and symbol: "1,200.00 USDC". Rounded down by
 * default, so a holding is never shown as more than it is; a dash while it is unread.
 */
export const formatUnitsWithSymbol = (
  units: bigint | undefined,
  decimals: number | undefined,
  symbol: string | undefined,
  rounding: AmountRounding = 'down',
  fractionDigits = SHOWN_DECIMALS
) =>
  units == null || decimals == null
    ? '-'
    : `${formatTokenAmount(new BigNumber(units.toString()).shiftedBy(-decimals), Math.min(fractionDigits, decimals), { rounding })}${
        symbol == null ? '' : ` ${symbol}`
      }`;

/**
 * A limit the wallet agrees to, such as a max fee, to its last nonzero unit and at least the usual two decimals, since
 * rounding it would misstate what is agreed to: "20.008 USDC", "20.00 USDC".
 */
export const formatExactUnitsWithSymbol = (
  units: bigint | undefined,
  decimals: number | undefined,
  symbol: string | undefined
) =>
  units == null || decimals == null
    ? '-'
    : formatUnitsWithSymbol(
        units,
        decimals,
        symbol,
        'down',
        Math.max(
          SHOWN_DECIMALS,
          new BigNumber(units.toString()).shiftedBy(-decimals).decimalPlaces() ?? 0
        )
      );

/**
 * One share's value in the asset, to four decimals unless more are asked for, or the asset's own when it has fewer:
 * "1.0014 USDC".
 */
export const formatSharePrice = (
  units: bigint | undefined,
  decimals: number | undefined,
  symbol: string | undefined,
  fractionDigits = SHARE_PRICE_DECIMALS
) => formatUnitsWithSymbol(units, decimals, symbol, 'down', fractionDigits);

/**
 * A fee rate given as a fraction scaled by 1e18 (`wad`), as a percent to two decimals, rounded up so a fee never reads
 * as lower than it is: "0.50%".
 */
export const formatWadPercent = (wad: bigint) =>
  `${formatTokenAmount(new BigNumber(wad.toString()).shiftedBy(-16), SHOWN_DECIMALS, { rounding: 'up' })}%`;

/** A rate given as a fraction scaled by 1e18 (`wad`), as a percent to its last digit and at least two decimals: "0.509%". */
export const formatExactWadPercent = (wad: bigint) => `${formatExactTokenAmount(wad, 16)}%`;

/** A dollar figure, "$1,234.56", for an amount of a dollar asset. */
export const formatDollars = (units: bigint, decimals: number) =>
  `$${new BigNumber(units.toString()).shiftedBy(-decimals).toFormat(2, BigNumber.ROUND_DOWN, GROUPED_FORMAT)}`;

export type ParsedAmountInput = {
  /** The amount as a plain decimal string, or '' when there is nothing to quote. Never rounded or cut short. */
  amount: string;
  /** Why the text is not an amount, in words, for the line under the field. */
  problem?: string;
  /** How the text was read, when that is not obvious from looking at it. */
  reading?: string;
};

const PLAIN_DECIMAL = /^\d*\.?\d*$/;
const COMMA_THOUSANDS_GROUPED = /^[1-9]\d{0,2}(,\d{3})+$/;
const SPACE_THOUSANDS_GROUPED = /^\d{1,3}( \d{3})+$/;
const AMOUNT_CHARACTERS = /^[\d.,\s]*$/;

export const MISPLACED_COMMA_PROBLEM =
  'Use commas for thousands and a point for decimals, like 1,234.56.';

const isAboveZero = (plainDecimal: string) => /[1-9]/.test(plainDecimal);

/**
 * What the text in an amount field means, for a token with `decimals` decimal places. A comma is a thousands
 * separator and nothing else; a comma anywhere else, a minus sign, an exponent, letters, a second decimal point and
 * more decimal places than the token has are refused with a reason rather than changed.
 */
export const parseAmountInput = (
  raw: string,
  decimals: number,
  symbol?: string
): ParsedAmountInput => {
  const text = raw.trim();
  if (text === '') return { amount: '' };

  if (/^[-−]/.test(text)) return { amount: '', problem: 'An amount cannot be negative.' };
  if (/\d[eE][+-]?\d/.test(text)) {
    return { amount: '', problem: 'Write the amount out in full, like 1000, rather than as 1e3.' };
  }
  if (!AMOUNT_CHARACTERS.test(text)) {
    return {
      amount: '',
      problem: 'Use only digits, a decimal point and commas between thousands, like 1,000.50.',
    };
  }
  if ((text.match(/\./g) ?? []).length > 1) {
    return { amount: '', problem: 'This amount has more than one decimal point.' };
  }

  const [wholePart, fractionPart] = text.split('.');
  const fractionDigits = fractionPart ?? '';
  if (fractionDigits.includes(',')) return { amount: '', problem: MISPLACED_COMMA_PROBLEM };
  if (!/^\d*$/.test(fractionDigits)) {
    return {
      amount: '',
      problem: 'Spaces only go before the decimal point, between groups of thousands.',
    };
  }

  const usesCommas = wholePart.includes(',');
  const usesSpaces = /\s/.test(wholePart);
  if (usesCommas && (usesSpaces || !COMMA_THOUSANDS_GROUPED.test(wholePart))) {
    return { amount: '', problem: MISPLACED_COMMA_PROBLEM };
  }
  if (usesSpaces && !SPACE_THOUSANDS_GROUPED.test(wholePart.replace(/\s+/g, ' '))) {
    return {
      amount: '',
      problem: 'The spaces in this amount are not between groups of three digits.',
    };
  }

  // Zeros past the token's last decimal place change nothing, so they are dropped rather than refused.
  const trailingZerosPastLastPlace =
    fractionDigits.length > decimals && /^0*$/.test(fractionDigits.slice(decimals));
  const keptFractionDigits = trailingZerosPastLastPlace
    ? fractionDigits.slice(0, decimals)
    : fractionDigits;

  const wholeDigits = wholePart.replace(/[,\s]/g, '');
  const plainDecimal =
    fractionPart == null || (trailingZerosPastLastPlace && keptFractionDigits === '')
      ? wholeDigits
      : `${wholeDigits}.${keptFractionDigits}`;
  if (!PLAIN_DECIMAL.test(plainDecimal) || plainDecimal === '.' || plainDecimal === '') {
    return { amount: '' };
  }

  if (keptFractionDigits.length > decimals) {
    const tokenName = symbol ?? 'This token';
    return {
      amount: '',
      problem:
        decimals === 0
          ? `${tokenName} has no decimal places, so only whole amounts can be sent.`
          : `${tokenName} has ${decimals} decimal places, so an amount with more cannot be sent exactly. Remove the extra digits.`,
    };
  }

  const reading = usesCommas
    ? `Read as ${plainDecimal}: a comma only separates thousands.`
    : usesSpaces
      ? `Read as ${plainDecimal}: the spaces separate thousands.`
      : trailingZerosPastLastPlace
        ? `Read as ${plainDecimal}: the zeros past ${symbol ?? 'the token'}'s last decimal place change nothing.`
        : undefined;

  return { amount: isAboveZero(plainDecimal) ? plainDecimal : '', reading };
};

/**
 * What an amount typed under a held balance sends. Every balance is shown rounded down, so the balance as shown means
 * all of it, as Max does, and an amount that would leave dust too small to show says so.
 */
export const amountAgainstHeld = ({
  amount,
  held,
  decimals,
  symbol,
}: {
  amount: string;
  held: bigint | undefined;
  decimals: number;
  symbol: string;
}): { amount: string; note?: string; isWholeBalance: boolean } => {
  if (amount === '' || held == null) return { amount, isWholeBalance: false };
  const typed = new BigNumber(amount);
  if (!typed.isFinite()) return { amount, isWholeBalance: false };
  const typedUnits = BigInt(typed.shiftedBy(decimals).integerValue(BigNumber.ROUND_DOWN).toFixed());
  const shownBalance = formatHeldAmount(held, decimals);
  if (typedUnits === held) return { amount, isWholeBalance: true };
  if (typedUnits > held || formatHeldAmount(typedUnits, decimals) !== shownBalance) {
    return { amount, isWholeBalance: false };
  }
  const exact = new BigNumber(held.toString()).shiftedBy(-decimals);
  if (typed.eq(shownBalance.replace(/,/g, ''))) {
    return {
      amount: exact.toFixed(),
      isWholeBalance: true,
      note: `Read as all of it: ${formatExactTokenAmount(held, decimals)} ${symbol}. The amount shown above is rounded down, so typing it means the whole amount.`,
    };
  }
  return {
    amount,
    isWholeBalance: false,
    note: `This leaves ${exact.minus(typed).toFixed()} ${symbol} behind, too little to show in the balance above. Use Max to include all of it.`,
  };
};

/** A wait in words: "about 25 minutes", "about 3 days". */
export const describeWait = (seconds: number): string => {
  if (seconds <= 0) return 'any moment now';
  if (seconds < 60) return 'under a minute';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `about ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.max(1, Math.round(seconds / 3600));
  if (hours < 48) return `about ${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(seconds / 86_400);
  return `about ${days} days`;
};

/**
 * An estimate of an amount, as a warning says it: whole units from a hundred up, two decimals below that. "1,210 USDC",
 * "12.35 USDC", "under 0.01 USDC".
 */
export const formatRoughAmount = (
  units: bigint,
  decimals: number,
  symbol: string,
  { rounding }: { rounding: AmountRounding } = { rounding: 'nearest' }
) => {
  const value = new BigNumber(units.toString()).shiftedBy(-decimals);
  if (value.gt(0) && value.lt(0.01) && rounding !== 'up') return `under 0.01 ${symbol}`;
  return `${value.toFormat(value.lt(100) ? SHOWN_DECIMALS : 0, BIG_NUMBER_ROUNDING[rounding], GROUPED_FORMAT)} ${symbol}`;
};

/** How much of `before` is gone at `after`, as a percent to two significant digits: "12%", "0.35%", "under 0.01%". */
export const formatLossPercent = (before: bigint, after: bigint) => {
  const percent = new BigNumber((before - after).toString()).times(100).div(before.toString());
  return percent.lt(0.01)
    ? 'under 0.01%'
    : `${percent.precision(2, BigNumber.ROUND_HALF_UP).toFormat(GROUPED_FORMAT)}%`;
};

/** Growth over a period, 1.05 for 5% more, as a plain signed percent: "+5.00%", "-11.95%". */
export const formatChangePercent = (growth: number) => {
  const percent = new BigNumber(growth).minus(1).times(100);
  return `${percent.gt(0) ? '+' : ''}${formatTokenAmount(percent, SHOWN_DECIMALS, { rounding: 'nearest' })}%`;
};

/** A rate given as a fraction, as a percent to two decimals: "4.50%". */
export const formatRatePercent = (rate: number) =>
  `${(rate * 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** A rate given as yearly growth, a fraction: "4.50% a year". */
export const formatYearlyGrowth = (yearlyRate: number) => `${formatRatePercent(yearlyRate)} a year`;

/** A moment on the chain's clock, as the Vaults pages print one. */
export const formatChainMoment = (secondsSince1970: bigint) =>
  new Date(Number(secondsSince1970) * 1000).toLocaleString('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/**
 * A day on the chain's clock, with its year only when that is not the year of `now`: "Wed, Feb 10". Its spaces do not
 * break, so a line that wraps keeps the date whole.
 */
export const formatChainDay = (secondsSince1970: bigint, now: bigint) => {
  const [day, today] = [secondsSince1970, now].map((seconds) => new Date(Number(seconds) * 1000));
  return day
    .toLocaleDateString('en', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: day.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    })
    .replace(/ /g, '\u00a0');
};

/** A recorded history's length in words: "under an hour", "about 3.5 days". */
export const describeRecordedLength = (seconds: number) => {
  const daySeconds = 86_400;
  if (seconds < 3_600) return 'under an hour';
  if (seconds < daySeconds) {
    const hours = Math.max(1, Math.round(seconds / 3_600));
    return `about ${hours} hour${hours === 1 ? '' : 's'}`;
  }
  const days = Math.round((seconds / daySeconds) * 10) / 10;
  return `about ${days.toLocaleString('en', { maximumFractionDigits: 1 })} day${days === 1 ? '' : 's'}`;
};
