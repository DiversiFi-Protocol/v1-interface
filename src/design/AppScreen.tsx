// The DiversiFi app screen from diversifi.tech/app (web/components/AppFlow.tsx), moved here as the front end only.
// Everything that touches money is the client's own code: quotes, approvals and transactions come from
// src/hooks/BackingPool (swapHook, mintHook, burnHook) where the reserve is the v1 BackingPool, and from
// src/hooks/ReserveManager (routerHooks) where it is the v2 reserve manager; balances from useAssetBalances, reserve
// figures from useReserveReading, and wallets from the existing Wagmi + ConnectKit setup. Screens for features the
// client app doesn't have (one-coin rebalance, our own terms step, activity history, market price) are left out.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { BigNumber } from 'bignumber.js';
import { useModal } from 'connectkit';
import { toast } from 'sonner';
import { type WalletClient } from 'viem';
import { useAccount, useDisconnect, useSwitchChain } from 'wagmi';

import {
  chainId as APP_CHAIN_ID,
  EXPLORER_URL,
  NETWORK_SENTENCE_NAME,
  NETWORK_SWITCH_NAME,
} from '@/constants/chain';
import { RESERVE_MANAGER_IS_V2 } from '@/constants/contracts';
import { EMPTY_ARR } from '@/constants/objects';
import { BACKED_TOKEN, type SupportedAsset } from '@/constants/tokens';

import {
  useBurnSteps,
  useBurnWithdrawalAmounts,
  useSimulateBurn,
} from '@/hooks/BackingPool/burnHook';
import { useMintDepositAmounts, useMintSteps, useSimulateMint } from '@/hooks/BackingPool/mintHook';
import {
  SWAP_TOLERANCE_BPS,
  plannedSwapFee,
  useGetSwapQuote,
  useSwapSteps,
} from '@/hooks/BackingPool/swapHook';
import { useMintLimit } from '@/hooks/ReserveManager/mintRequirement';
import {
  useRouterBurnSteps,
  useRouterBurnWithdrawalAmounts,
  useRouterMintDepositAmounts,
  useRouterMintSteps,
  useRouterSimulateBurn,
  useRouterSimulateMint,
} from '@/hooks/ReserveManager/routerHooks';
import { useReserveFigures } from '@/hooks/ReserveManager/useReserveFigures';
import { hasReadFailed } from '@/hooks/steadyRead';
import { useAssetBalances } from '@/hooks/useAssetBalances';
import { useDebounce } from '@/hooks/useDebounce';
import { useTransactingWallet } from '@/hooks/useTransactingWallet';

import { isUnansweredRead } from '@/lib/contractReverts';
import { BIG_NUMBERS, MustBigNumber } from '@/lib/numbers';
import { objectFromEntries } from '@/lib/objectHelpers';
import { placeRefusalIn, transactingRefusalIn } from '@/lib/transacting/refusals';
import { formatUnitsWithSymbol } from '@/lib/vaults/amounts';
import { mayHaveBeenSent } from '@/lib/vaults/steps';

import DfiusdV1Notice from './DfiusdV1Notice';
import InfoTip from './InfoTip';
import PlaceRefusedButton from './PlaceRefusedButton';
import { ReserveBar } from './ReserveBar';
import s from './app.module.css';
import { type Coin, FIXED_BASKET, RESERVE_PAGE_URL, f2, hhmm } from './coinData';
import { Mark, MiniBar, TokenIcon } from './coins';
import ReservePage from './reserves/ReservePage';
import { useReserveReading } from './useReserveReading';
import { useOnWalletButtonDisconnect } from './walletButtonDisconnect';

type View = 'amount' | 'review' | 'done';
type Tab = 'swap' | 'contribute';
type Toast = { color: string; text: string; word: string } | null;
type StepResult = { success: boolean; error?: unknown; received?: bigint };
type Step = {
  type: string;
  execute: (signer: WalletClient) => Promise<StepResult>;
  minAmountOut?: bigint;
};

const CHAIN_NAMES: Record<number, string> = {
  1: 'Ethereum mainnet',
  10: 'OP Mainnet',
  56: 'BNB Chain',
  137: 'Polygon',
  8453: 'Base',
  42161: 'Arbitrum One',
  43114: 'Avalanche',
  31337: 'DiversiFi devnet',
  11155111: 'Sepolia',
};
/**
 * Mint and redeem go through the v2 mint-burn router, with a limit per coin and a deadline, where the reserve is the
 * v2 reserve manager, and straight to the BackingPool on v1. `RESERVE_MANAGER_IS_V2` is fixed when the app is built,
 * so each name below is one hook for the app's whole life and the rules of hooks hold.
 */
const useMintDepositAmountsHere = RESERVE_MANAGER_IS_V2
  ? useRouterMintDepositAmounts
  : useMintDepositAmounts;
const useSimulateMintHere = RESERVE_MANAGER_IS_V2 ? useRouterSimulateMint : useSimulateMint;
const useMintStepsHere = RESERVE_MANAGER_IS_V2 ? useRouterMintSteps : useMintSteps;
const useBurnWithdrawalAmountsHere = RESERVE_MANAGER_IS_V2
  ? useRouterBurnWithdrawalAmounts
  : useBurnWithdrawalAmounts;
const useSimulateBurnHere = RESERVE_MANAGER_IS_V2 ? useRouterSimulateBurn : useSimulateBurn;
const useBurnStepsHere = RESERVE_MANAGER_IS_V2 ? useRouterBurnSteps : useBurnSteps;
/**
 * DFiUSD v1 is being deprecated, so where the page runs on the v1 BackingPool, buying DFiUSD in a swap and minting it
 * are off and the screen opens on selling and redeeming, which stay open so holders can still leave. On v2 all four
 * stay on.
 */
const V1_BUYING_AND_MINTING_OFF = !RESERVE_MANAGER_IS_V2;

/**
 * The requests sent with limits taken from amounts the review showed. One that stops is not sent again as it was: its
 * amounts are dropped where it is sent, and trying again starts over from new ones. On v1, minting and redeeming have
 * no limits, so they resume where they stopped, as an approval does everywhere.
 */
const REQUESTS_WITH_LIMITS = RESERVE_MANAGER_IS_V2 ? ['swap', 'mint', 'burn'] : ['swap'];

const ABOVE_BALANCE = 'amount is above your balance.';

const NETWORK_ONLY = `${NETWORK_SENTENCE_NAME[0].toUpperCase()}${NETWORK_SENTENCE_NAME.slice(1)} only.`;

/** The swap's pool fee in words: one pool on Ethereum, one or two recorded pools on the devnet. */
const poolFeeWords = (fee: { feePercent: number; poolCount: number } | undefined) =>
  fee == null
    ? 'no Uniswap route'
    : fee.poolCount === 1
      ? `${fee.feePercent}% Uniswap pool fee`
      : `${fee.feePercent}% across ${fee.poolCount} Uniswap pools`;

const STEP_LABELS: Record<string, string> = {
  network: 'switch network',
  approve: 'approve',
  'approve-permit2': 'Permit2 approval',
  swap: 'swap',
  mint: 'mint',
  burn: 'redeem',
};

const short = (a?: string) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
// Balances are cut to the cent, so the shown balance is exactly what clicking it fills in, and never more than is held.
// They stay BigNumber up to the cut: as a float, 1.15 * 100 is 114.99999999999999, which cuts to 1.14.
const cutToCent = (n: BigNumber) => n.decimalPlaces(2, BigNumber.ROUND_DOWN);
/** A wallet balance, or a figure worked out from one, as shown: a dash where it is not read, so never a false zero. */
const balanceText = (n: BigNumber | undefined) =>
  n === undefined ? '-' : cutToCent(n).toFormat(2);
const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function isRejection(e: unknown) {
  for (
    let c = e as { name?: string; code?: number; cause?: unknown } | undefined;
    c;
    c = c.cause as typeof c
  ) {
    if (c.name === 'UserRejectedRequestError' || c.code === 4001) return true;
  }
  return false;
}

/**
 * Runs a job's approve and sign steps: a one-step job runs once directly; a multi-step job is handed to the
 * auto-runner, which runs each step after the previous one succeeds; an error stops the job and leaves the caller to
 * `retry` that step or `start` a new job. A step never starts while another still waits for the wallet, so the wallet is
 * never asked twice, and a retried final step counts as done, so the confirmation screen shows. Each press requests the
 * wallet, and without one the screen stays as it was before the press.
 */
function useStepRunner(
  requestWallet: () => Promise<WalletClient | undefined>,
  onComplete: (lastResult: StepResult) => void
) {
  const [steps, setSteps] = useState<Step[]>(); // multi-step jobs only
  const [single, setSingle] = useState<Step[]>(); // a one-step job, kept for retry; never auto-run
  const [asked, setAsked] = useState<Step[]>(); // a new job whose press still waits for the wallet
  const [idx, setIdx] = useState(0);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const wallet = useRef<WalletClient | undefined>(undefined);
  const done = useRef(onComplete);
  done.current = onComplete;

  // Counts the presses, and the screen being left, so a wallet that is granted after either sends nothing.
  const press = useRef(0);
  useEffect(
    () => () => {
      press.current += 1;
    },
    []
  );

  /** Locks the screen, requests the wallet and says whether this press may go on with it. */
  const takeWallet = async () => {
    const thisPress = ++press.current;
    setBusy(true);
    setError(undefined);
    const granted = await requestWallet();
    if (thisPress !== press.current) return false;
    if (granted == null) {
      setAsked(undefined);
      setBusy(busy);
      setError(error);
      return false;
    }
    wallet.current = granted;
    return true;
  };

  const run = async (step: Step) => {
    if (running.current || wallet.current == null) return null;
    running.current = true;
    try {
      return await step.execute(wallet.current);
    } finally {
      running.current = false;
    }
  };

  useEffect(() => {
    async function autoPromptSteps() {
      if (steps == null || steps.length === 0 || steps[idx] == null) return;
      const res = await run(steps[idx]);
      if (!res) return;
      if (res.success && idx < steps.length - 1) setIdx((prev) => prev + 1);
      else if (res.success) done.current(res);
      if (!res.success && res.error) setError(res.error);
    }
    autoPromptSteps();
  }, [steps, idx]);

  const start = async (all: Step[] | undefined) => {
    const first = all?.at(0);
    if (all == null || all.length === 0 || !first) {
      toast.error('Something went wrong');
      return;
    }
    if (running.current) return;
    // Until the wallet is granted the review shows this job, not the stopped one before it with its old least.
    setAsked(all);
    if (!(await takeWallet())) return;
    setAsked(undefined);
    setIdx(0);
    if (all.length === 1) {
      setSteps(undefined);
      setSingle(all);
      const res = await run(first);
      if (!res) return;
      if (res.success) done.current(res);
      else {
        setBusy(false);
        setError(res.error);
      }
    } else {
      setSingle(undefined);
      setSteps(all);
    }
  };

  const retry = async () => {
    if (single) return start(single);
    const step = steps?.[idx];
    if (step == null || running.current || !(await takeWallet())) return;
    const res = await run(step);
    if (!res) return;
    if (res.success && idx < steps!.length - 1) setIdx((prev) => prev + 1);
    else if (res.success) done.current(res);
    else setError(res.error);
  };

  const reset = useCallback(() => {
    press.current += 1;
    setAsked(undefined);
    setSteps(undefined);
    setSingle(undefined);
    setIdx(0);
    setBusy(false);
    setError(undefined);
  }, []);

  return { steps, job: asked ?? steps ?? single, idx, error, busy, start, retry, reset };
}

/* Coin picker: a styled pill over a native <select>, so it works with keyboards, screen readers and phone pickers. */
function CoinPick({
  id,
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string; color: string; note?: string; disabled?: boolean }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  // The basket can still be loading, so there may be no options yet: the pill then shows the basket bar and "…".
  const cur = options.find((o) => o.value === value) ?? options.at(0);
  return (
    <span className={s.pick}>
      {cur?.color ? (
        <i className="sw" style={{ background: cur.color }} />
      ) : (
        <MiniBar width={22} height={8} gap={1} radius={1} />
      )}
      <span>{cur?.label ?? '…'}</span>
      <svg viewBox="0 0 12 12" width={10} height={10} aria-hidden="true">
        <path
          d="M2.5 4.5 6 8l3.5-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <select
        id={id}
        aria-label={label}
        value={value}
        disabled={disabled || options.length === 0}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
            {o.note ? ` · ${o.note}` : ''}
          </option>
        ))}
      </select>
    </span>
  );
}

/* Fixed DFiUSD tag, same size as the picker. */
const DfiTag = () => (
  <span className={s.unit}>
    <TokenIcon size={18} />
    DFiUSD
  </span>
);
const BasketTag = () => (
  <span className={s.unit}>
    <MiniBar width={22} height={8} gap={1} radius={1} />
    basket
  </span>
);
const FlipIcon = () => (
  <svg
    viewBox="0 0 16 16"
    width={16}
    height={16}
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.4}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 2.5v11M2.5 11 5 13.5 7.5 11M11 13.5v-11M8.5 5 11 2.5 13.5 5" />
  </svg>
);

export default function AppScreen() {
  const reading = useReserveReading();
  // The basket in the reserve bar's order: the fixed list on v1, the reserve manager's own list on v2.
  const basketCoins = reading.coins;
  const { address, isConnected, chainId } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const { setOpen: openConnectKit } = useModal();
  const { isWalletReady, refusal, requestWallet } = useTransactingWallet();
  const placeRefusal = placeRefusalIn(refusal);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const connected = mounted && isConnected;
  const wrongNet = connected && chainId !== APP_CHAIN_ID;

  const [step, setStep] = useState<View>('amount');
  const [tab, setTab] = useState<Tab>('swap');
  // swap: 'buy' pays a coin for DFiUSD, 'sell' pays DFiUSD for a coin.
  const [side, setSide] = useState<'buy' | 'sell'>(V1_BUYING_AND_MINTING_OFF ? 'sell' : 'buy');
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const [dir, setDir] = useState<'mint' | 'redeem'>(V1_BUYING_AND_MINTING_OFF ? 'redeem' : 'mint');
  const [amount, setAmount] = useState('');
  const [focus, setFocus] = useState(false);
  const [toast_, setToast] = useState<Toast>(null);
  const [done, setDone] = useState<{
    at: number;
    title: string;
    sumIn: string;
    sumOut: string;
    inLabel: string;
  } | null>(null);
  const toastT = useRef(0);
  const showToast = (t: Toast, ms?: number) => {
    clearTimeout(toastT.current);
    setToast(t);
    if (ms) toastT.current = window.setTimeout(() => setToast(null), ms);
  };

  const view = !connected ? 'connect' : wrongNet ? 'wrong-network' : step;

  /* ---------- wallet balances (client hook) ---------- */
  const { balances } = useAssetBalances();
  const balBy = useMemo(
    () => objectFromEntries((balances ?? EMPTY_ARR).map((a) => [a.address.toLowerCase(), a])),
    [balances]
  );
  // The exact balance, undefined until it is read and where its read failed, which useAssetBalances answers with ''.
  const balOf = (a: SupportedAsset) => {
    const balance = balBy[a.address.toLowerCase()]?.balance;
    return balance ? MustBigNumber(balance) : undefined;
  };
  // Whether the wallet holds an amount, compared exactly; undefined where the balance is not read.
  const holds = (a: SupportedAsset, needed: string) => balOf(a)?.gte(MustBigNumber(needed));
  const dfiusdBalance = balOf(BACKED_TOKEN);

  /* ---------- amount ---------- */
  const debounced = useDebounce(amount);
  const settled = debounced === amount;
  const amt = num(amount);
  const isSwap = tab === 'swap';
  const isMint = tab === 'contribute' && dir === 'mint';
  const isRedeem = tab === 'contribute' && dir === 'redeem';
  const directionOff = V1_BUYING_AND_MINTING_OFF && ((isSwap && side === 'buy') || isMint);

  /* ---------- swap (client swapHook) ---------- */
  const balanceOrZero = (c: Coin) => balOf(c.asset) ?? BIG_NUMBERS.ZERO;
  const richest = basketCoins.reduce(
    (best, c, i) => (balanceOrZero(c).gt(balanceOrZero(basketCoins[best])) ? i : best),
    0
  );
  const sIdx = swapIdx != null && swapIdx < basketCoins.length ? swapIdx : richest;
  // Until a v2 basket is read there is no coin to pick: the swap quotes nothing (empty amount) meanwhile.
  const sCoin: Coin | undefined = basketCoins[sIdx];
  const swapCoin = sCoin?.asset ?? BACKED_TOKEN;
  const assetIn = side === 'buy' ? swapCoin : BACKED_TOKEN;
  const assetOut = side === 'buy' ? BACKED_TOKEN : swapCoin;
  const inT = side === 'buy' ? (sCoin?.t ?? '') : 'DFiUSD';
  const outT = side === 'buy' ? 'DFiUSD' : (sCoin?.t ?? '');
  const swapAmount = isSwap && sCoin != null ? debounced : '';
  const swapQuote = useGetSwapQuote({ assetIn, assetOut, amount: swapAmount });
  const { leastAmountOut, amountOut = '' } = swapQuote?.data ?? {};
  const swapSteps = useSwapSteps({
    assetIn,
    assetOut,
    amount: swapAmount,
    minAmountOut: leastAmountOut,
  });
  // With no coin picked yet, assetIn stands in as DFiUSD, whose balance is not the paying coin's.
  const swapPayBal = side === 'buy' && sCoin == null ? undefined : balOf(assetIn);
  const hasQuoteFailed = isSwap && amt > 0 && settled && swapQuote.isError;
  const isPriceUnread = hasQuoteFailed && isUnansweredRead(swapQuote.error);
  // An amount typed again after its price failed has no error until its new tries end: nothing is known to blame yet.
  const hasPoolRefused = hasQuoteFailed && swapQuote.error != null && !isPriceUnread;
  // The last quote stays when a refresh fails: the review goes on stating it, the form does not pass it for current.
  const quotedOut = isSwap && settled && swapQuote.data && amt > 0 ? num(amountOut) : null;
  const swapOut = isPriceUnread ? null : quotedOut;
  const isSwapAboveBalance = isSwap && swapPayBal?.lt(MustBigNumber(amount)) === true;
  let swapErr = '';
  if (hasPoolRefused) swapErr = 'the pool can’t fill this amount. try a smaller one.';
  else if (isSwapAboveBalance) swapErr = ABOVE_BALANCE;
  // An unread price is not the amount's fault, so it leaves the amount box unmarked.
  const swapNote = swapErr || (isPriceUnread ? 'couldn’t load the price. retrying.' : '');
  const rateText =
    swapOut !== null && amt > 0
      ? side === 'buy'
        ? `1 ${inT} = ${(swapOut / amt).toFixed(4)} DFiUSD`
        : `1 DFiUSD = ${(swapOut / amt).toFixed(4)} ${outT}`
      : '—';
  const poolFee = poolFeeWords(swapQuote.data ?? plannedSwapFee(assetIn, assetOut));
  const swapValid =
    isSwap &&
    !directionOff &&
    swapPayBal !== undefined &&
    amt > 0 &&
    swapOut !== null &&
    !swapErr &&
    (swapSteps.data?.length ?? 0) > 0;

  /* ---------- full-basket mint (client mintHook) ---------- */
  const mintAmount = isMint ? debounced : '';
  const mintDeposits = useMintDepositAmountsHere({ amount: mintAmount });
  const mintSim = useSimulateMintHere({ amount: mintAmount });
  const mintSteps = useMintStepsHere({ amount: mintAmount });
  const depositBy = new Map(
    (mintDeposits ?? []).map((d) => [d.address.toLowerCase(), num(d.depositAmount)])
  );
  const holdsEachDeposit = basketCoins.map(({ asset }) => {
    const d = mintDeposits?.find((a) => a.address.toLowerCase() === asset.address.toLowerCase());
    return d == null ? true : holds(asset, d.depositAmount);
  });
  // "You can mint up to": undefined while a balance or a figure it depends on is not read, since any one of them can be
  // the smallest. On v2 it comes from the same sums as the deposits above, so the wallet always holds the deposits of
  // the amount it fills in.
  const v2MintLimit = useMintLimit({ balances });
  // On v1, where minting is off, it is display only: the smallest balance ÷ target share, without the fee, by the
  // target shares the backing panel draws.
  const { rows: reserveRows } = useReserveFigures(FIXED_BASKET);
  const v1MintLimit = useMemo(() => {
    const caps: BigNumber[] = [];
    for (const row of reserveRows ?? []) {
      if (row.targetShare === 0) continue;
      const balance = balOf(row);
      if (row.targetShare === undefined || balance === undefined) return undefined;
      caps.push(balance.div(row.targetShare));
    }
    return caps.length
      ? BigNumber.max(0, cutToCent(BigNumber.min(...caps)).minus(0.01))
      : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reserveRows, balBy]);
  const maxMint = RESERVE_MANAGER_IS_V2 ? v2MintLimit : v1MintLimit;

  /* ---------- full-basket redeem (client burnHook) ---------- */
  const burnAmount = isRedeem ? debounced : '';
  const withdrawals = useBurnWithdrawalAmountsHere({ burnAmount });
  const burnSim = useSimulateBurnHere({ amount: burnAmount });
  const burnSteps = useBurnStepsHere({ amount: burnAmount });
  const withdrawBy = new Map(
    (withdrawals ?? []).map((w) => [w.address.toLowerCase(), num(w.withdrawalAmount)])
  );

  const basketActive = tab === 'contribute';
  // One balance read and too small is enough to call the amount too large; calling it covered takes every balance.
  const heldForBasket = isMint ? holdsEachDeposit : [holds(BACKED_TOKEN, burnAmount)];
  const isBasketAboveBalance = basketActive && amt > 0 && settled && heldForBasket.includes(false);
  const error = isBasketAboveBalance ? ABOVE_BALANCE : '';
  const basketQuoted = isMint
    ? !!mintDeposits && mintDeposits.length > 0
    : !!withdrawals && withdrawals.length > 0;
  const basketSteps = isMint ? mintSteps : burnSteps;
  const valid =
    basketActive &&
    !directionOff &&
    amt > 0 &&
    settled &&
    basketQuoted &&
    heldForBasket.every((held) => held === true) &&
    (basketSteps.data?.length ?? 0) > 0;
  const redeemNet = basketCoins.reduce(
    (t, c) => t + (withdrawBy.get(c.asset.address.toLowerCase()) ?? 0),
    0
  );
  const depositTotal = basketCoins.reduce(
    (t, c) => t + (depositBy.get(c.asset.address.toLowerCase()) ?? 0),
    0
  );
  const networkCost = isSwap
    ? swapQuote.data?.networkCost
    : isMint
      ? mintSim.data?.networkCost
      : burnSim.data?.networkCost;
  const approvalsNeeded =
    (isMint ? mintSteps.data : undefined)?.filter((x) => x.type === 'approve').length ?? 0;

  /* ---------- review summary ---------- */
  const summary = isSwap
    ? {
        title: 'review your swap.',
        in: `${f2(amt)} ${inT}`,
        out: quotedOut == null ? '…' : `≈ ${f2(quotedOut)} ${outT}`,
      }
    : isMint
      ? {
          title: 'review your mint.',
          in: basketQuoted ? `${f2(depositTotal)} across the basket` : '…',
          out: `${f2(amt)} DFiUSD`,
        }
      : {
          title: 'review your redemption.',
          in: `${f2(amt)} DFiUSD`,
          out: basketQuoted ? `≈ ${f2(redeemNet)} across the basket` : '…',
        };
  const activeSteps = (isSwap ? swapSteps.data : isMint ? mintSteps.data : burnSteps.data) as
    | Step[]
    | undefined;

  const reset = () => {
    setStep('amount');
    setAmount('');
    setToast(null);
    setDone(null);
    runner.reset();
  };
  const runner = useStepRunner(requestWallet, ({ received }) => {
    setDone({
      at: Date.now(),
      title: isSwap ? 'swap confirmed.' : isMint ? 'mint confirmed.' : 'redemption confirmed.',
      sumIn: summary.in,
      sumOut:
        received == null ? summary.out : formatUnitsWithSymbol(received, assetOut.decimals, outT),
      inLabel: isSwap ? 'you paid' : isMint ? 'you added' : 'you redeemed',
    });
    setStep('done');
    showToast(
      {
        color: 'var(--ok)',
        text: isSwap ? 'swap confirmed.' : isMint ? 'mint confirmed.' : 'redemption confirmed.',
        word: 'CONFIRMED',
      },
      5000
    );
  });
  // The shell's wallet button disconnecting the wallet starts the screen over.
  useOnWalletButtonDisconnect(reset);
  const confirm = () => runner.start(activeSteps);
  const stopped = runner.error != null;
  const startsOver = stopped && REQUESTS_WITH_LIMITS.includes(runner.job?.[runner.idx]?.type ?? '');
  // Once confirmed, the steps being sent: a new quote during the approvals empties or replaces `activeSteps`.
  const reviewedSteps = startsOver ? activeSteps : (runner.job ?? activeSteps);
  const statedLeast = reviewedSteps?.find((x) => x.type === 'swap')?.minAmountOut;
  const isSending = runner.busy && !stopped;
  const areStepsReady = (stopped && !startsOver) || !!activeSteps?.length;
  // Checked on the review as on the form: a mint's new amounts can take more of a coin than the wallet holds.
  const isAboveBalance = isSwapAboveBalance || isBasketAboveBalance;
  /** What stopped, and where trying again starts over, whether the new amounts are there yet. */
  const stopMessage = () => {
    const appRefusal = transactingRefusalIn(runner.error);
    if (appRefusal != null) return appRefusal.shortMessage.toLowerCase();
    const declined = isRejection(runner.error);
    const nothingSent = 'you rejected the request in your wallet. nothing was sent.';
    if (!startsOver) {
      if (declined) return nothingSent;
      return `that step didn’t go through.${isAboveBalance ? '' : ' you can try it again.'}`;
    }
    const request = isSwap ? 'swap' : isMint ? 'mint' : 'redemption';
    const maybeSent = mayHaveBeenSent(runner.error);
    const whatStopped = declined
      ? nothingSent
      : maybeSent
        ? `your ${request} may have been sent. check your wallet before you try again.`
        : `the ${request} didn’t go through.`;
    if (!areStepsReady) {
      const readFailed = isSwap
        ? swapQuote.isError || hasReadFailed(swapSteps)
        : hasReadFailed(basketSteps);
      const [awaited, unread] = isSwap
        ? ['getting a new quote…', 'a new quote could not be read yet.']
        : ['getting new amounts…', 'new amounts could not be read yet.'];
      return `${whatStopped} ${readFailed ? unread : awaited}`;
    }
    return maybeSent || isAboveBalance
      ? whatStopped
      : `${whatStopped} check the new amounts, then try again.`;
  };
  const reviewNote = [
    stopped ? stopMessage() : '',
    isAboveBalance && !isSending ? ABOVE_BALANCE : '',
  ]
    .filter(Boolean)
    .join(' ');

  /* ---------- amount input ---------- */
  const onAmount = (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value.replace(/[^0-9.]/g, '');
    const i = v.indexOf('.');
    if (i >= 0)
      v =
        v.slice(0, i + 1) +
        v
          .slice(i + 1)
          .replace(/\./g, '')
          .slice(0, 2);
    setAmount(v);
  };
  const fill = (n: BigNumber) => setAmount(cutToCent(n).toFixed(2));
  const clear = () => setAmount('');
  const goTab = (t: Tab) => {
    setTab(t);
    clear();
  };
  const goDir = (d: 'mint' | 'redeem') => {
    setDir(d);
    clear();
  };

  /* ---------- connecting: the client's ConnectKit window lists every wallet ---------- */
  const openWalletList = () => openConnectKit(true);

  const inputStyle = (bad: boolean) => ({
    borderColor: bad ? 'var(--crit)' : focus ? 'var(--fg)' : 'var(--strong)',
    boxShadow: focus ? '0 0 0 3px var(--bg), 0 0 0 5px var(--signal)' : 'none',
  });
  const amountInput = (bad: boolean, label: string) => (
    <input
      id="amount"
      aria-label={label}
      value={amount}
      onChange={onAmount}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      disabled={directionOff}
      aria-invalid={bad}
      aria-describedby={bad ? 'amount-err' : undefined}
    />
  );
  // Balance line: clicking the balance fills it in, once it is read; a note on the amount sits right beside it.
  const balLine = (text: string, n: BigNumber | undefined, note: string) => (
    <div className={s.balRow}>
      <span className={s.balLeft}>
        <button
          type="button"
          className={s.balBtn}
          onClick={() => n && fill(n)}
          disabled={n === undefined || directionOff}
        >
          {text}
        </button>
        {note && (
          <span id="amount-err" role="alert" className={s.balErr}>
            {note}
          </span>
        )}
      </span>
      <button
        type="button"
        className={s.max}
        onClick={() => n && fill(n)}
        disabled={n === undefined || directionOff}
      >
        max
      </button>
    </div>
  );
  const deprecationLine = directionOff && (
    <div className={s.titleRow}>
      <p className={s.offLine}>
        <i className="dot" style={{ background: 'var(--warn)' }} />
        DFiUSD v1 is being deprecated.
      </p>
      <InfoTip label="about buying and minting" testId="dfiusd-v1-deprecated-info">
        Buying and minting DFiUSD are off while v1 winds down. You can still sell DFiUSD or redeem
        it for the basket coins.
      </InfoTip>
    </div>
  );
  const MixList = () => (
    <div className={s.boxMix}>
      {basketCoins.map((c, i) => {
        const key = c.asset.address.toLowerCase();
        const dep = depositBy.get(key) ?? 0;
        const low = isMint && holdsEachDeposit[i] === false;
        const val = isMint ? f2(dep) : f2(withdrawBy.get(key) ?? 0);
        const quoted = amt > 0 && settled && basketQuoted;
        return (
          <div key={c.t} className={s.mixRow}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <i className="sw" style={{ background: c.color }} />
              {c.t}
              <span style={{ fontSize: 12 }} className="dim">
                {isMint
                  ? `balance ${balanceText(balOf(c.asset))}`
                  : reading.mode === 'live'
                    ? reading.figures[i].current.toFixed(1) + '%'
                    : '-'}
              </span>
            </span>
            <span
              style={{
                fontWeight: 600,
                color: low ? 'var(--crit)' : quoted ? 'var(--fg)' : 'var(--dim)',
              }}
            >
              {quoted ? val : '0.00'}
            </span>
          </div>
        );
      })}
    </div>
  );
  const stepsList = (list: Step[] | undefined) => {
    if (!list?.length) return '—';
    if (list !== runner.steps) return list.map((x) => STEP_LABELS[x.type] ?? x.type).join(' + ');
    return runner.steps
      .map(
        (x, i) =>
          `${i < runner.idx ? '✓ ' : i === runner.idx && runner.busy && runner.error == null ? '… ' : ''}${STEP_LABELS[x.type] ?? x.type}`
      )
      .join(' + ');
  };

  return (
    <>
      <main className={s.main}>
        <h1 className="sr-only">swap, mint and redeem DFiUSD</h1>
        {/* The notice speaks of v1, so it shows only where this page runs on the v1 BackingPool. */}
        {!RESERVE_MANAGER_IS_V2 && <DfiusdV1Notice />}
        <section aria-label="swap, mint and redeem" className={s.flow}>
          {view === 'connect' && (
            <div className={s.connect}>
              <Mark size={72} />
              <p className="h3" style={{ maxWidth: '18em' }}>
                {placeRefusal == null
                  ? 'connect a wallet to swap, mint or redeem DFiUSD.'
                  : 'connect a wallet to see your balance.'}
              </p>
              <button
                type="button"
                className={`btn btn-primary ${s.b52} ${s.connectButton}`}
                onClick={openWalletList}
              >
                connect wallet
              </button>
              <p className="foot">{NETWORK_ONLY} Connecting doesn&apos;t move any funds.</p>
            </div>
          )}

          {view === 'wrong-network' && (
            <div className={s.col} style={{ flex: 1 }}>
              <div className="rail">
                <span
                  style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--warn)' }}
                >
                  <i className="dot" style={{ background: 'var(--warn)' }} />
                  WRONG NETWORK
                </span>
                <span>{short(address)}</span>
              </div>
              <div className={s.titleRow}>
                <p className="h3">your wallet is on another network.</p>
                <InfoTip label="about switching networks" testId="dfiusd-network-info">
                  DFiUSD and the reserve contract are on {NETWORK_SENTENCE_NAME}. Switch networks in
                  your wallet to continue.
                </InfoTip>
              </div>
              <dl className={s.dl}>
                <div>
                  <dt>wallet network</dt>
                  <dd className="mono" style={{ color: 'var(--warn)' }}>
                    {CHAIN_NAMES[chainId ?? 0] ?? `chain ${chainId}`}
                  </dd>
                </div>
                <div>
                  <dt>required</dt>
                  <dd className="mono">{CHAIN_NAMES[APP_CHAIN_ID] ?? `chain ${APP_CHAIN_ID}`}</dd>
                </div>
              </dl>
              <div className={s.btnRow}>
                <button
                  type="button"
                  className={`btn btn-secondary ${s.b52}`}
                  style={{ flex: 1 }}
                  onClick={() => disconnect()}
                >
                  disconnect
                </button>
                <button
                  type="button"
                  className={`btn btn-primary ${s.b52}`}
                  style={{ flex: 2 }}
                  onClick={() => switchChain({ chainId: APP_CHAIN_ID })}
                >
                  switch to {NETWORK_SWITCH_NAME}
                </button>
              </div>
            </div>
          )}

          {view === 'amount' && (
            <div className={s.col}>
              <div className={s.tabRow}>
                <div role="tablist" aria-label="mode" className={s.tabs}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'swap'}
                    className={tab === 'swap' ? s.tabOn : undefined}
                    onClick={() => goTab('swap')}
                  >
                    swap
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'contribute'}
                    className={tab === 'contribute' ? s.tabOn : undefined}
                    onClick={() => goTab('contribute')}
                  >
                    mint &amp; redeem
                  </button>
                </div>
                <InfoTip
                  label={isSwap ? 'about swapping' : isMint ? 'about minting' : 'about redeeming'}
                  testId="dfiusd-mode-info"
                >
                  {isSwap
                    ? 'Trade one coin for DFiUSD, or back, in one step, through the DFiUSD pools on Uniswap.'
                    : isMint
                      ? 'Deposit every basket coin at the target split, and get DFiUSD 1:1.'
                      : 'Give DFiUSD and receive the current mix of every basket coin.'}
                </InfoTip>
              </div>

              {/* ---------- SWAP: one coin in or out at market, like a DEX ---------- */}
              {tab === 'swap' && (
                <>
                  <div className={s.pair}>
                    <div
                      className={`${s.box} ${directionOff ? s.boxOff : ''}`}
                      style={inputStyle(!!swapErr)}
                    >
                      <label htmlFor="amount" className={s.flabel}>
                        you pay
                      </label>
                      <div className={s.boxRow}>
                        {amountInput(!!swapErr, 'you pay')}
                        {side === 'buy' ? (
                          <CoinPick
                            id="swapcoin"
                            label="pay with"
                            value={String(sIdx)}
                            onChange={(v) => setSwapIdx(Number(v))}
                            options={basketCoins.map((c, i) => ({
                              value: String(i),
                              label: c.t,
                              color: c.color,
                              note: balanceText(balOf(c.asset)),
                            }))}
                            disabled={directionOff}
                          />
                        ) : (
                          <DfiTag />
                        )}
                      </div>
                      {balLine(`balance ${balanceText(swapPayBal)} ${inT}`, swapPayBal, swapNote)}
                    </div>

                    <button
                      type="button"
                      className={s.flip}
                      aria-label="switch what you pay and what you receive"
                      onClick={() => {
                        setSide(side === 'buy' ? 'sell' : 'buy');
                        clear();
                      }}
                    >
                      <FlipIcon />
                    </button>

                    <div className={`${s.box} ${s.boxOut}`}>
                      <span className={s.flabel}>you receive</span>
                      <div className={s.boxRow}>
                        <span
                          className={s.quoteAmt}
                          style={{ color: swapOut !== null ? 'var(--fg)' : 'var(--strong)' }}
                        >
                          {swapOut !== null
                            ? f2(swapOut)
                            : isPriceUnread
                              ? '-'
                              : amt > 0 && !swapErr
                                ? '…'
                                : '0.00'}
                        </span>
                        {side === 'sell' ? (
                          <CoinPick
                            id="swapcoin"
                            label="receive"
                            value={String(sIdx)}
                            onChange={(v) => setSwapIdx(Number(v))}
                            options={basketCoins.map((c, i) => ({
                              value: String(i),
                              label: c.t,
                              color: c.color,
                            }))}
                          />
                        ) : (
                          <DfiTag />
                        )}
                      </div>
                    </div>
                  </div>

                  <dl className={s.dl} style={{ fontSize: 14 }}>
                    <div>
                      <dt>rate</dt>
                      <dd className="mono">{rateText}</dd>
                    </div>
                    <div>
                      <dt>fee</dt>
                      <dd className="mono">
                        {swapQuote.data && swapOut !== null
                          ? `$${swapQuote.data.fee} · ${poolFee}`
                          : poolFee}
                      </dd>
                    </div>
                    <div>
                      <dt>network cost (est.)</dt>
                      <dd className="mono">
                        {swapOut !== null && networkCost ? `$${networkCost}` : '—'}
                      </dd>
                    </div>
                  </dl>

                  {deprecationLine}
                  {placeRefusal != null ? (
                    <PlaceRefusedButton refusal={placeRefusal} isLowercase testId="dfiusd-submit" />
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-primary ${s.b52}`}
                      disabled={!swapValid}
                      onClick={() => {
                        if (swapValid) {
                          setSwapIdx(sIdx);
                          setStep('review');
                        }
                      }}
                    >
                      review swap
                    </button>
                  )}
                  <div className={s.alts}>
                    <button type="button" className={s.advLink} onClick={() => goTab('contribute')}>
                      or mint &amp; redeem with the reserve directly →
                    </button>
                  </div>
                </>
              )}

              {/* ---------- MINT & REDEEM: the full basket, laid out like swap ---------- */}
              {tab === 'contribute' && (
                <>
                  <div className={s.pair}>
                    <div
                      className={`${s.box} ${directionOff ? s.boxOff : ''}`}
                      style={inputStyle(!!error)}
                    >
                      <label htmlFor="amount" className={s.flabel}>
                        {isMint ? 'you add (value in DFiUSD)' : 'you give'}
                      </label>
                      <div className={s.boxRow}>
                        {amountInput(!!error, isMint ? 'value to add' : 'you give')}
                        {isMint ? <BasketTag /> : <DfiTag />}
                      </div>
                      {isMint
                        ? balLine(`you can mint up to ${balanceText(maxMint)}`, maxMint, error)
                        : balLine(
                            `balance ${balanceText(dfiusdBalance)} DFiUSD`,
                            dfiusdBalance,
                            error
                          )}
                      {isMint && <MixList />}
                    </div>

                    <button
                      type="button"
                      className={s.flip}
                      aria-label={dir === 'mint' ? 'switch to redeem' : 'switch to mint'}
                      onClick={() => goDir(dir === 'mint' ? 'redeem' : 'mint')}
                    >
                      <FlipIcon />
                    </button>

                    <div className={`${s.box} ${s.boxOut}`}>
                      <span className={s.flabel}>{isMint ? 'you get' : 'you receive'}</span>
                      <div className={s.boxRow}>
                        <span
                          className={s.quoteAmt}
                          style={{ color: valid ? 'var(--fg)' : 'var(--strong)' }}
                        >
                          {valid ? f2(isMint ? amt : redeemNet) : '0.00'}
                        </span>
                        {isMint ? <DfiTag /> : <BasketTag />}
                      </div>
                      {!isMint && <MixList />}
                    </div>
                  </div>

                  <dl className={s.dl} style={{ fontSize: 14 }}>
                    <div>
                      <dt>network cost (est.)</dt>
                      <dd className="mono">{valid && networkCost ? `$${networkCost}` : '—'}</dd>
                    </div>
                    {isMint && (
                      <div>
                        <dt>approvals</dt>
                        <dd className="mono">
                          {valid
                            ? approvalsNeeded
                              ? `${approvalsNeeded} of ${basketCoins.length} coins`
                              : 'none needed'
                            : '—'}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {deprecationLine}
                  {placeRefusal != null ? (
                    <PlaceRefusedButton refusal={placeRefusal} isLowercase testId="dfiusd-submit" />
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-primary ${s.b52}`}
                      disabled={!valid}
                      onClick={() => valid && setStep('review')}
                    >
                      review {isMint ? 'mint' : 'redeem'}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {view === 'review' && (
            <div className={s.col}>
              <div className="rail">
                <span>REVIEW · {isSwap ? 'SWAP' : isMint ? 'MINT' : 'REDEEM'}</span>
                <span>STEP 2 OF 2</span>
              </div>
              <div className={s.titleRow}>
                <p className="h3">{summary.title}</p>
                <InfoTip label="about this request" testId="dfiusd-review-info">
                  {isSwap
                    ? `Swaps run through the DFiUSD pools on Uniswap. A swap that would pay less than the least shown, ${Number(SWAP_TOLERANCE_BPS) / 100}% under the quote, doesn’t go through.`
                    : 'Amounts are worked out from the reserve contract.'}{' '}
                  Your wallet will ask you to confirm each request.
                </InfoTip>
              </div>
              <dl className={s.dl}>
                <div>
                  <dt>{isSwap ? 'you pay' : isMint ? 'you deposit' : 'you redeem'}</dt>
                  <dd className="mono" style={{ fontWeight: 600 }}>
                    {summary.in}
                  </dd>
                </div>
                <div>
                  <dt>you receive</dt>
                  <dd className="mono" style={{ fontWeight: 600 }}>
                    {summary.out}
                  </dd>
                </div>
                {isSwap && (
                  <div>
                    <dt>you receive at least</dt>
                    <dd className="mono" data-testid="dfiusd-swap-least">
                      {statedLeast == null
                        ? '…'
                        : formatUnitsWithSymbol(statedLeast, assetOut.decimals, outT)}
                    </dd>
                  </div>
                )}
                {isSwap && (
                  <div>
                    <dt>fee</dt>
                    <dd className="mono">
                      {swapQuote.data ? `$${swapQuote.data.fee} · ${poolFee}` : poolFee}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>network cost (est.)</dt>
                  <dd className="mono">{networkCost ? `$${networkCost}` : '—'}</dd>
                </div>
                <div>
                  <dt>wallet requests</dt>
                  <dd className="mono" data-testid="dfiusd-wallet-requests">
                    {stepsList(reviewedSteps)}
                  </dd>
                </div>
              </dl>
              {basketActive && (
                <div className={s.mix} data-testid="dfiusd-review-coins">
                  {basketCoins.map((c) => (
                    <div key={c.t} className={s.mixRow}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <i className="sw" style={{ background: c.color }} />
                        {c.t}
                      </span>
                      <span style={{ fontWeight: 600 }}>
                        {basketQuoted
                          ? f2(
                              (isMint ? depositBy : withdrawBy).get(
                                c.asset.address.toLowerCase()
                              ) ?? 0
                            )
                          : '…'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {reviewNote && (
                <p role="alert" className="small" style={{ color: 'var(--crit)' }}>
                  {reviewNote}
                </p>
              )}
              <div className={s.btnRow}>
                <button
                  type="button"
                  className={`btn btn-secondary ${s.b52}`}
                  style={{ flex: 1 }}
                  disabled={isSending}
                  onClick={() => {
                    setStep('amount');
                    runner.reset();
                  }}
                >
                  back
                </button>
                {placeRefusal != null && !isSending ? (
                  <div style={{ flex: 2 }}>
                    <PlaceRefusedButton refusal={placeRefusal} isLowercase testId="dfiusd-submit" />
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`btn btn-primary ${s.b52}`}
                    style={{ flex: 2 }}
                    disabled={!isWalletReady || isSending || !areStepsReady || isAboveBalance}
                    onClick={stopped && !startsOver ? runner.retry : confirm}
                  >
                    {isSending ? 'waiting…' : stopped ? 'try again' : 'confirm'}
                  </button>
                )}
              </div>
            </div>
          )}

          {view === 'done' && done && (
            <div className={s.col} style={{ flex: 1 }}>
              <div className="rail">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ok)' }}>
                  <i className="dot" style={{ background: 'var(--ok)' }} />
                  CONFIRMED
                </span>
                <span>{hhmm(done.at)} UTC</span>
              </div>
              <p
                style={{
                  fontSize: 'clamp(28px, 3vw, 40px)',
                  lineHeight: 1.08,
                  letterSpacing: '-0.03em',
                }}
              >
                {done.title}
              </p>
              <dl className={s.dl}>
                <div>
                  <dt>{done.inLabel}</dt>
                  <dd className="mono">{done.sumIn}</dd>
                </div>
                <div>
                  <dt>you received</dt>
                  <dd className="mono" style={{ fontWeight: 600 }}>
                    {done.sumOut}
                  </dd>
                </div>
                {EXPLORER_URL != null && (
                  <div>
                    <dt>transactions</dt>
                    <dd>
                      <a
                        href={`${EXPLORER_URL}/address/${address}`}
                        target="_blank"
                        rel="noopener"
                        className="mono"
                        style={{ fontSize: 14 }}
                      >
                        {short(address)} · etherscan ↗
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
              <div className={s.btnRow}>
                {RESERVE_PAGE_URL != null && (
                  <a
                    href={RESERVE_PAGE_URL}
                    className={`btn btn-secondary ${s.b52}`}
                    style={{ flex: 1 }}
                  >
                    check the reserve
                  </a>
                )}
                <button
                  type="button"
                  className={`btn btn-primary ${s.b52}`}
                  style={{ flex: 1 }}
                  onClick={reset}
                >
                  done
                </button>
              </div>
            </div>
          )}
        </section>

        <aside aria-label="backing" className={s.aside}>
          <div className="rail">
            <span>BACKING</span>
            {reading.mode === 'live' ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--fg)' }}>
                <span className="livedot" />
                LIVE · {hhmm(reading.readAt)} UTC
              </span>
            ) : reading.mode === 'loading' ? (
              <span>READING</span>
            ) : (
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--warn)' }}>
                <i className="dot" style={{ background: 'var(--warn)' }} />
                COULD NOT BE READ
              </span>
            )}
          </div>
          <p
            style={{
              fontSize: 'clamp(20px, 2vw, 24px)',
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
            }}
          >
            every DFiUSD is backed by the whole basket.
          </p>
          <ReserveBar reading={reading} size="md" readout showTotal={false} status />
          {RESERVE_PAGE_URL != null && (
            <a href={RESERVE_PAGE_URL} style={{ fontSize: 15 }}>
              check the reserve →
            </a>
          )}
        </aside>
        <ReservePage />
      </main>

      {toast_ && (
        <div role="status" className={s.toast}>
          <i className="dot" style={{ background: toast_.color }} />
          <span>{toast_.text}</span>
          <span className={s.toastWord} style={{ color: toast_.color }}>
            {toast_.word}
          </span>
        </div>
      )}
    </>
  );
}
