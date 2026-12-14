import {
  type Address,
  decodeFunctionData,
  getAddress,
  type Hex,
  isAddressEqual,
  keccak256,
  parseAbi,
  toHex,
  zeroAddress,
  zeroHash,
} from 'viem';

import { timelockControllerAbi } from '@/abi/timelockController';
import { usdPrimeDepositScreenerAbi } from '@/abi/usdPrimeDepositScreener';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { usdPrimeWithdrawalScreenerAbi } from '@/abi/usdPrimeWithdrawalScreener';

import type { VaultSnapshot } from '@/hooks/Vaults/useVaults';

import {
  formatChainDay,
  formatChainMoment,
  formatUnitsWithSymbol,
  formatWadPercent,
  formatYearlyGrowth,
} from '@/lib/vaults/amounts';
import type { WaitingCall } from '@/lib/vaults/timelockQueue';
import type { UsdPrimeState } from '@/lib/vaults/usdPrime';
import { borrowerName, describePeriod } from '@/lib/vaults/usdPrimeInvestments';
import type { UsdPrimeOutlook } from '@/lib/vaults/usdPrimeOutlook';

/** The rights a timelock gives out, as OpenZeppelin names them. */
const TIMELOCK_RIGHTS: Record<Hex, string> = {
  [keccak256(toHex('PROPOSER_ROLE'))]: 'schedule changes',
  [keccak256(toHex('EXECUTOR_ROLE'))]: 'run changes that are ready',
  [keccak256(toHex('CANCELLER_ROLE'))]: 'cancel scheduled changes',
};

/** With the one admin function `IUsdPrimeVault`, which the generated ABI is made from, leaves to OpenZeppelin. */
const vaultAdminAbi = [
  ...usdPrimeVaultAbi,
  ...parseAbi(['function upgradeToAndCall(address newImplementation, bytes data) payable']),
] as const;

const WHAT_A_MOVE_CAN_LOSE = 'Anything Aave doesn’t pay back then is taken off the share value.';

type Context = { vault: VaultSnapshot; state: UsdPrimeState; outlook: UsdPrimeOutlook };

const changed = (name: string, before: string, after: string) =>
  before === after ? [] : `${name} from ${before} to ${after}`;

const describeVaultChange = (data: Hex, { vault, state, outlook }: Context) => {
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  const inShares = (units: bigint) => formatUnitsWithSymbol(units, vault.shareDecimals, 'shares');
  const nameOf = (borrowerId: bigint) =>
    outlook.loans?.borrowers.find((borrower) => borrower.borrowerId === borrowerId)?.name ??
    `borrower ${borrowerId}`;
  const { functionName, args } = decodeFunctionData({ abi: vaultAdminAbi, data });
  switch (functionName) {
    case 'setFees': {
      const [fees] = args;
      const changes = [
        changed(
          'Deposit fee',
          formatWadPercent(state.fees.depositFeeWad),
          formatWadPercent(fees.depositFeeWad)
        ),
        changed(
          'Flat deposit fee',
          inAsset(state.fees.flatDepositFee),
          inAsset(fees.flatDepositFee)
        ),
        changed(
          'Withdrawal fee',
          formatWadPercent(state.fees.withdrawalFeeWad),
          formatWadPercent(fees.withdrawalFeeWad)
        ),
        changed(
          'Flat withdrawal fee',
          inAsset(state.fees.flatWithdrawalFee),
          inAsset(fees.flatWithdrawalFee)
        ),
        changed(
          'Performance fee',
          formatWadPercent(state.fees.performanceFeeWad),
          formatWadPercent(fees.performanceFeeWad)
        ),
        isAddressEqual(state.fees.feeRecipient, fees.feeRecipient)
          ? []
          : `Fees paid to ${fees.feeRecipient}`,
      ].flat();
      return changes.length === 0
        ? 'The fees are set again to what they are now.'
        : `${changes.join('. ')}.`;
    }
    case 'setRequestMinimums': {
      const changes = [
        changed('Smallest deposit', inAsset(state.minimumDeposit), inAsset(args[0])),
        changed('Smallest withdrawal', inShares(state.minimumRedeemShares), inShares(args[1])),
      ].flat();
      return changes.length === 0
        ? 'The smallest deposit and withdrawal are set again to what they are now.'
        : `${changes.join('. ')}.`;
    }
    case 'addBorrower': {
      const [{ label, drawLimit, rateWad }] = args;
      const name = borrowerName(0n, label);
      return `A new borrower${label === zeroHash ? '' : `, ${name},`} can be lent up to ${inAsset(drawLimit)} at ${formatYearlyGrowth(Number(rateWad) / 1e18)}, once it accepts.`;
    }
    case 'proposeBorrowerTerms': {
      const [borrowerId, { drawLimit, rateWad, noticePeriod }] = args;
      return `New terms are offered to ${nameOf(borrowerId)}: up to ${inAsset(drawLimit)} at ${formatYearlyGrowth(Number(rateWad) / 1e18)}, with ${describePeriod(noticePeriod)} to repay when asked. They start once it accepts.`;
    }
    case 'withdrawBorrowerTerms':
      return `The new terms offered to ${nameOf(args[0])} are taken back.`;
    case 'replaceDrawer':
      return `${nameOf(args[0])} borrows through another wallet, ${args[1]}.`;
    case 'writeDown':
      return outlook.loans == null
        ? `A write-down of the loan to ${nameOf(args[0])}, to ${inAsset(args[1])}.`
        : `A write-down of the loan to ${nameOf(args[0])} that takes nothing off the share value.`;
    case 'forgive':
      return `${inAsset(args[1])} that ${nameOf(args[0])} owes is forgiven. The share value does not change.`;
    case 'closeBorrower':
      return outlook.loans == null
        ? `The loan to ${nameOf(args[0])} is closed, and what is left of it is lost.`
        : `The loan to ${nameOf(args[0])} is closed. The share value does not change.`;
    case 'resetHighWaterMark':
      return 'The performance fee is taken on gains above the share value of that moment, even if it has been higher before.';
    case 'setVenue':
      return args[0] === zeroAddress
        ? `${vault.assetSymbol} not lent out stays in the vault and earns nothing. ${WHAT_A_MOVE_CAN_LOSE}`
        : `${vault.assetSymbol} not lent out moves to another place, ${args[0]}. ${WHAT_A_MOVE_CAN_LOSE}`;
    case 'setOperatorRole':
      return `The vault’s daily work is handed to ${args[0]}.`;
    case 'setAdmin':
      return `Control of the vault is handed to ${args[0]}.`;
    case 'upgradeToAndCall':
      return `The vault’s code is replaced with the one at ${args[0]}, which can change any of its rules.${
        args[1] === '0x' ? '' : ' A step this page can’t read runs with it.'
      }`;
    default:
      return undefined;
  }
};

const describeScreenerChange = (
  data: Hex,
  { vault, state }: Context,
  side: 'deposit' | 'withdrawal'
) => {
  const inAsset = (units: bigint) =>
    formatUnitsWithSymbol(units, vault.assetDecimals, vault.assetSymbol);
  const { functionName, args } = decodeFunctionData({
    abi: side === 'deposit' ? usdPrimeDepositScreenerAbi : usdPrimeWithdrawalScreenerAbi,
    data,
  });
  if (functionName === 'setScreeningFee') {
    const now = side === 'deposit' ? state.depositScreeningFee : state.withdrawalScreeningFee;
    return now === args[0]
      ? `The fee for checking a ${side} is set again to what it is now.`
      : `The fee for checking a ${side} goes from ${inAsset(now)} to ${inAsset(args[0])}.`;
  }
  if (functionName === 'setFeeRecipient') {
    return `The fee for checking a ${side} is paid to ${args[0]}.`;
  }
  return undefined;
};

const describeTimelockChange = (data: Hex) => {
  const { functionName, args } = decodeFunctionData({ abi: timelockControllerAbi, data });
  if (functionName === 'updateDelay') {
    return `Changes scheduled after it wait at least ${describePeriod(args[0])} before they can run.`;
  }
  if (functionName === 'grantRole' || functionName === 'revokeRole') {
    const right = TIMELOCK_RIGHTS[args[0]];
    if (right == null) return undefined;
    return functionName === 'grantRole'
      ? `${args[1]} gets the right to ${right}.`
      : `${args[1]} loses the right to ${right}.`;
  }
  return undefined;
};

/** What one waiting call does, in a sentence for a saver. One this page cannot read is said to be just that. */
const describeChange = ({ target, data }: WaitingCall, context: Context) => {
  const { vault, state, outlook } = context;
  const isFor = (contract: Address | undefined) =>
    contract != null && isAddressEqual(target, contract);
  try {
    const words = isFor(vault.entry.address)
      ? describeVaultChange(data, context)
      : isFor(state.depositScreener)
        ? describeScreenerChange(data, context, 'deposit')
        : isFor(state.withdrawalScreener)
          ? describeScreenerChange(data, context, 'withdrawal')
          : isFor(outlook.schedule?.timelock)
            ? describeTimelockChange(data)
            : undefined;
    if (words != null) return words;
  } catch {
    // Calldata its contract's ABI has no function for, which is said below.
  }
  return `A change this page can’t read, to the contract ${getAddress(target)}.`;
};

export type ScheduledChanges = {
  title: string;
  changes: { key: string; when: string; words: string }[];
};

/**
 * Every admin change waiting in the timelock but the losses, which the warning box says. Undefined when there is none.
 */
export const describeScheduledChanges = (
  vault: VaultSnapshot,
  state: UsdPrimeState,
  outlook: UsdPrimeOutlook
): ScheduledChanges | undefined => {
  const calls = outlook.schedule?.calls ?? [];
  const others = calls.filter(({ loss }) => loss == null).map(({ call }) => call);
  if (others.length === 0) return undefined;
  const { chainTime } = outlook;
  const isReady = others[0].readyAt <= chainTime;
  const first = formatChainDay(others[0].readyAt, chainTime);
  const other = others.length === calls.length ? '' : 'other ';
  return {
    title:
      others.length === 1
        ? `1 ${other}admin change ${isReady ? 'can run any time now' : `is scheduled for ${first}`}`
        : `${others.length} ${other}admin changes are scheduled, the first ${isReady ? 'ready to run now' : `for ${first}`}`,
    changes: others.map((call, index) => ({
      key: `${call.operationId}:${index}`,
      when: call.readyAt <= chainTime ? 'Any time now' : `From ${formatChainMoment(call.readyAt)}`,
      words: describeChange(call, { vault, state, outlook }),
    })),
  };
};
