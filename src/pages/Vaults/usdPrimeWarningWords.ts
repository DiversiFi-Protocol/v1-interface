import type { UsdPrimeOutlookRead } from '@/hooks/Vaults/useUsdPrimeOutlook';

import {
  formatChainDay,
  formatChainMoment,
  formatLossPercent,
  formatRoughAmount,
  formatSharePrice,
  formatUnitsWithSymbol,
  USD_PRIME_SHARE_PRICE_DECIMALS,
} from '@/lib/vaults/amounts';
import type {
  ScheduledLoss,
  UsdPrimeBorrower,
  UsdPrimeOutlook,
} from '@/lib/vaults/usdPrimeOutlook';
import { assetsOfShares, type UsdPrimePool } from '@/lib/vaults/usdPrimePricing';

/**
 * The words of the box that warns USD Prime's savers before a loss: when it lands, what one share is worth before and
 * after, what it takes from this wallet, and who is late. A booked loss that is still ahead leads, with its date even
 * when its size cannot be worked out; with none, a late borrower does, with what it would cost if the late money never
 * came.
 */
export type LossWarning = {
  title: string;
  detail: string;
  /** The paragraphs behind the box's info icon. */
  explanation: string[];
  scheduled: { readyAt: bigint; canLandNow: boolean } | null;
};

const DAY_SECONDS = 86_400n;

const total = <Item>(items: readonly Item[], assetsOf: (item: Item) => bigint) =>
  items.reduce((sum, item) => sum + assetsOf(item), 0n);

const earliest = (moments: readonly bigint[]) => moments.reduce((a, b) => (b < a ? b : a));

type LateBorrower = UsdPrimeBorrower & Required<Pick<UsdPrimeBorrower, 'late'>>;

const describeDaysLate = (borrowers: readonly LateBorrower[], chainTime: bigint) => {
  const days = (chainTime - earliest(borrowers.map(({ late }) => late.since))) / DAY_SECONDS;
  const length = days === 0n ? 'less than a day' : `${days} day${days === 1n ? '' : 's'}`;
  return borrowers.length === 1
    ? `A borrower is ${length} late`
    : `${borrowers.length} borrowers are ${days === 0n ? '' : 'up to '}${length} late`;
};

/**
 * What losing `assets` does to one share and to this wallet. The wallet's shares are those it holds, those in its
 * withdrawal requests, which are priced only when they settle, and those of a settled deposit still to collect. Null
 * while Aave cannot be read: every share price is then far too low already.
 */
const describeEffect = (
  { vault, state }: UsdPrimeOutlookRead,
  pool: UsdPrimePool,
  assets: bigint
) => {
  if (state.venueUnreadable || pool.totalAssets === 0n) return null;
  const left = assets < pool.totalAssets ? pool.totalAssets - assets : 0n;
  const oneShare = 10n ** BigInt(pool.shareDecimals);
  const before = assetsOfShares(pool, oneShare, pool.totalAssets);
  const after = assetsOfShares(pool, oneShare, left);
  const shareValue = (units: bigint, fractionDigits?: number) =>
    formatSharePrice(units, pool.assetDecimals, undefined, fractionDigits);
  // Six decimals, all of USDC's, where four would print the same figure twice.
  const fractionDigits =
    shareValue(before) === shareValue(after) ? USD_PRIME_SHARE_PRICE_DECIMALS : undefined;

  const requests = state.wallet;
  const shares =
    vault.wallet == null || requests == null
      ? 0n
      : vault.wallet.shares + requests.pendingRedeemShares + requests.claimableDepositShares;
  const walletLoss =
    assetsOfShares(pool, shares, pool.totalAssets) - assetsOfShares(pool, shares, left);
  // A frozen wallet's settled deposit reads as no shares, and only the newest requests are read.
  const mayLeaveSomeOut =
    requests != null &&
    (!requests.complete || (requests.isFrozen && requests.claimableDepositAssets > 0n));
  const roughLoss = (rounding: 'nearest' | 'down') =>
    formatRoughAmount(walletLoss, pool.assetDecimals, vault.assetSymbol, { rounding });
  const aCent = 10n ** BigInt(Math.max(pool.assetDecimals - 2, 0));
  const forWallet = !mayLeaveSomeOut
    ? walletLoss === 0n
      ? ''
      : ` For you: about ${roughLoss('nearest')} less.`
    : // What is left out may then be all the wallet has.
      walletLoss < aCent
      ? ' Your own amount can’t be worked out: not all of your requests could be read.'
      : ` For you: at least ${roughLoss('down')} less.`;
  return {
    percent: formatLossPercent(before, after),
    shareValue: `${shareValue(before, fractionDigits)} to about ${shareValue(after, fractionDigits)} ${vault.assetSymbol}`,
    forWallet,
  };
};

const WHO_BEARS_IT =
  'A loss falls on every share alike, those in withdrawal requests too until they settle. Deposits still waiting to settle are not touched.';
const CANNOT_WORK_OUT =
  'What that does to the share value can’t be worked out while Aave can’t be read.';

export const describeLossWarning = (read: UsdPrimeOutlookRead): LossWarning | undefined => {
  const { vault, outlook } = read;
  const { chainTime, loans, schedule } = outlook;
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  const losses = (schedule?.calls ?? []).flatMap(({ loss }) => loss ?? []);
  const lateBorrowers = (loans?.borrowers ?? []).filter(
    (borrower): borrower is LateBorrower => borrower.late != null
  );

  const aboutLateLoans = lateBorrowers.map(
    ({ name, late }) =>
      `${name} has not paid ${inAsset(late.missed)}, due since ${formatChainMoment(late.since)}. It is still owed, and the share value counts no interest on this loan until it is paid.`
  );

  if (losses.length > 0) {
    const assets = total(losses, (loss) => loss.assets ?? 0n);
    const effect = loans == null ? null : describeEffect(read, loans.pool, assets);
    const readyAt = earliest(losses.map((loss) => loss.readyAt));
    const canLandNow = readyAt <= chainTime;
    const size =
      loans == null ? '' : ` of ${effect == null ? inAsset(assets) : `about ${effect.percent}`}`;
    const when = canLandNow ? 'any time now' : formatChainDay(readyAt, chainTime);
    const describeLoss = (loss: ScheduledLoss) =>
      `DiversiFi has scheduled ${
        loss.closesLoan
          ? `the loan to ${loss.borrowerName} to be closed, which writes off ${loss.assets == null ? 'what is' : `the ${inAsset(loss.assets)}`} still counted of it`
          : `a write-down${loss.assets == null ? '' : ` of ${inAsset(loss.assets)}`} on the loan to ${loss.borrowerName}`
      }. It can run ${loss.readyAt <= chainTime ? 'now' : `from ${formatChainMoment(loss.readyAt)}`}, and can still be cancelled until it does.`;
    return {
      title:
        losses.length === 1
          ? `A loss${size} ${canLandNow ? 'can land' : 'lands'} ${when}`
          : `Losses${size} ${canLandNow ? 'can land' : 'land from'} ${when}`,
      detail: [
        loans == null
          ? 'The loans could not be read, so what it takes can’t be worked out right now.'
          : effect == null
            ? `If no more is repaid, the vault has ${inAsset(assets)} less. ${CANNOT_WORK_OUT}`
            : `If no more is repaid: share value ${effect.shareValue}.${effect.forWallet}`,
        lateBorrowers.length > 0 && `${describeDaysLate(lateBorrowers, chainTime)}.`,
      ]
        .filter((part) => part !== false)
        .join(' '),
      explanation: [
        ...losses.map(describeLoss),
        WHO_BEARS_IT,
        ...(loans == null
          ? []
          : [
              'The figures are worked out from today’s amounts, so they can move a little before then. Anything repaid first makes the loss smaller.',
            ]),
        ...aboutLateLoans,
      ],
      scheduled: { readyAt, canLandNow },
    };
  }

  if (loans == null || lateBorrowers.length === 0) return undefined;
  const atRisk = total(lateBorrowers, ({ late }) => late.atRisk);
  const effect = describeEffect(read, loans.pool, atRisk);
  const firstMissed = formatChainDay(
    earliest(lateBorrowers.map(({ late }) => late.since)),
    chainTime
  );
  const isOne = lateBorrowers.length === 1;
  return {
    title: `${describeDaysLate(lateBorrowers, chainTime)}: ${
      isOne ? 'payment was due' : 'the first payment was due'
    } ${firstMissed}`,
    detail:
      atRisk === 0n
        ? `The share value already leaves the late payment${isOne ? '' : 's'} out, so it would not fall further.`
        : effect == null
          ? `Without the late payment${isOne ? '' : 's'} the vault has ${inAsset(atRisk)} less. ${CANNOT_WORK_OUT}`
          : `If the late ${isOne ? 'payment never comes' : 'payments never come'}: share value ${effect.shareValue}.${effect.forWallet}`,
    explanation: [
      ...aboutLateLoans,
      ...(schedule?.complete === true
        ? ['No loss is scheduled. If one is, its date shows here first.']
        : []),
      ...(atRisk === 0n ? [] : [WHO_BEARS_IT]),
    ],
    scheduled: null,
  };
};

/**
 * What the page could not look for, or undefined when every read landed. It is said in the warning's place, where
 * nothing at all would read as no warning.
 */
export const describeUncheckedOutlook = (outlook: UsdPrimeOutlook | null): string | undefined => {
  const missed = [
    outlook?.loans == null && 'late loans',
    outlook?.schedule?.complete !== true && 'scheduled losses',
  ].filter((part) => part !== false);
  return missed.length === 0
    ? undefined
    : `Could not check for ${missed.join(' or ')}. Trying again.`;
};
