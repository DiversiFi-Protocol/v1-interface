/**
 * How the account tests write the figures they expect, worked out from the chain's raw units with integer arithmetic,
 * so an expected figure never comes from the app's own formatting.
 *
 * Plain version: the tests turn the blockchain's whole numbers into the text the page should show, on their own.
 */

/** `units` of a token with `decimals` decimals, cut (never rounded) to `fractionDigits` and grouped: "1,234.56". */
export const unitsText = (units: bigint, decimals: number, fractionDigits = 2) => {
  const scale = 10n ** BigInt(decimals);
  const whole = units / scale;
  const fraction = ((units % scale) * 10n ** BigInt(fractionDigits)) / scale;
  return `${whole.toLocaleString('en-US')}.${fraction.toString().padStart(fractionDigits, '0')}`;
};

/** A dollar asset's `units` as dollars, cut to the cent: "$1,234.56". */
export const dollarsText = (units: bigint, decimals: number) => `$${unitsText(units, decimals)}`;

/** The short address the account block shows: the first six and last four characters. */
export const shortAddress = (address: string) => `${address.slice(0, 6)}...${address.slice(-4)}`;
