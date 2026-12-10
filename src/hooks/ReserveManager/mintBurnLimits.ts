import type { Address } from 'viem';

/** One coin and an amount of it, in its own units: the router's `AssetAmount`. */
export type AssetAmount = { assetAddress: Address; amount: bigint };

/**
 * How much worse than the dry run each coin of a mint or burn may come when "Exact only" is not
 * ticked: 1%. A mint may then take up to 1% more of each coin, and a burn pay up to 1% less of each.
 */
export const LIMIT_TOLERANCE_PERCENT = 1n;

/**
 * The most a mint may take of a coin it is quoted to take `amount` of: exactly `amount` with
 * "Exact only" ticked, and otherwise `amount` plus 1%, rounded up, so the limit is never tighter
 * than the tolerance says.
 */
export const mostToPay = (amount: bigint, exactOnly: boolean): bigint =>
  exactOnly ? amount : (amount * (100n + LIMIT_TOLERANCE_PERCENT) + 99n) / 100n;

/**
 * The least a burn must pay of a coin it is quoted to pay `amount` of: exactly `amount` with
 * "Exact only" ticked, and otherwise `amount` less 1%, rounded down, so the limit is never tighter
 * than the tolerance says.
 */
export const leastToReceive = (amount: bigint, exactOnly: boolean): bigint =>
  exactOnly ? amount : (amount * (100n - LIMIT_TOLERANCE_PERCENT)) / 100n;

const keyOf = (address: Address) => address.toLowerCase();

/** Every coin either list names, the dry run's first and in its order. */
const coinsOf = (first: readonly AssetAmount[], second: readonly AssetAmount[]) => {
  const seen = new Set<string>();
  const coins: Address[] = [];
  for (const { assetAddress } of [...first, ...second]) {
    if (seen.has(keyOf(assetAddress))) continue;
    seen.add(keyOf(assetAddress));
    coins.push(assetAddress);
  }
  return coins;
};

const amountsByCoin = (amounts: readonly AssetAmount[]) =>
  new Map(amounts.map(({ assetAddress, amount }) => [keyOf(assetAddress), amount]));

/**
 * The `maxInputs` a mint is sent through the router with, one per coin.
 *
 * Each is the most the dry run made right before sending allows (`mostToPay` of what it pulled),
 * held to the most the review showed for that coin (`mostToPay` of the reviewed amount), so the
 * mint never lands on worse terms than the review promised even if the state moved between the
 * review and the dry run. A coin the review never showed the mint taking gets a limit of zero, so a
 * mint that would take any of it is refused; a coin the dry run does not take keeps the review's
 * limit, which a mint taking none of it meets.
 *
 * Plain version: for every coin, the most the mint may take is worked out from a test run made
 * just before sending, but it is never allowed to be more than the most you were shown.
 */
export const mintMaxInputs = ({
  simulated,
  reviewed,
  exactOnly,
}: {
  simulated: readonly AssetAmount[];
  reviewed: readonly AssetAmount[];
  exactOnly: boolean;
}): AssetAmount[] => {
  const simulatedByCoin = amountsByCoin(simulated);
  const reviewedByCoin = amountsByCoin(reviewed);
  return coinsOf(simulated, reviewed).map((assetAddress) => {
    const reviewedAmount = reviewedByCoin.get(keyOf(assetAddress));
    const simulatedAmount = simulatedByCoin.get(keyOf(assetAddress));
    const reviewedLimit = reviewedAmount == null ? 0n : mostToPay(reviewedAmount, exactOnly);
    const simulatedLimit =
      simulatedAmount == null ? reviewedLimit : mostToPay(simulatedAmount, exactOnly);
    return {
      assetAddress,
      amount: simulatedLimit < reviewedLimit ? simulatedLimit : reviewedLimit,
    };
  });
};

/**
 * The `minOutputs` a burn is sent through the router with, one per coin.
 *
 * Each is the least the dry run made right before sending allows (`leastToReceive` of what it
 * paid), held to the least the review showed for that coin (`leastToReceive` of the reviewed
 * amount), so the burn never lands on worse terms than the review promised even if the state moved
 * between the review and the dry run. A coin the review showed but the dry run does not pay keeps
 * the review's limit, so a burn that would pay none of it is refused.
 *
 * Plain version: for every coin, the least the burn must pay is worked out from a test run made just
 * before sending, but it is never allowed to be less than the least you were shown.
 */
export const burnMinOutputs = ({
  simulated,
  reviewed,
  exactOnly,
}: {
  simulated: readonly AssetAmount[];
  reviewed: readonly AssetAmount[];
  exactOnly: boolean;
}): AssetAmount[] => {
  const simulatedByCoin = amountsByCoin(simulated);
  const reviewedByCoin = amountsByCoin(reviewed);
  return coinsOf(simulated, reviewed).map((assetAddress) => {
    const reviewedAmount = reviewedByCoin.get(keyOf(assetAddress));
    const simulatedAmount = simulatedByCoin.get(keyOf(assetAddress));
    const reviewedLimit = reviewedAmount == null ? 0n : leastToReceive(reviewedAmount, exactOnly);
    const simulatedLimit =
      simulatedAmount == null ? 0n : leastToReceive(simulatedAmount, exactOnly);
    return {
      assetAddress,
      amount: simulatedLimit > reviewedLimit ? simulatedLimit : reviewedLimit,
    };
  });
};

/** The dry run's answer as plain amounts, from the router's `AssetAmount[]` return. */
export const assetAmountsOf = (result: unknown): AssetAmount[] | undefined =>
  Array.isArray(result)
    ? result.map((entry: { assetAddress: Address; amount: bigint }) => ({
        assetAddress: entry.assetAddress,
        amount: entry.amount,
      }))
    : undefined;
