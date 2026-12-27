// Ported from v2-interface (src/hooks/MiscVaults/useUsdPrimeFeeQuote.ts), plus the expected amount received and the lens's quote.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePublicClient } from 'wagmi';

import { usdPrimeLensAbi } from '@/abi/usdPrimeLens';
import { usdPrimeVaultAbi } from '@/abi/usdPrimeVault';
import { chain } from '@/constants/chain';
import type { VaultEntry } from '@/constants/vaults';

import { useSteadyRead } from '@/hooks/steadyRead';

import { VAULT_QUERY_SCOPE } from '@/lib/vaults/steps';
import { findOwnLens, type UsdPrimeState } from '@/lib/vaults/usdPrime';

/** How often a typed amount's fees are quoted again. */
const FEE_QUOTE_POLL_MS = 5_000;

export type UsdPrimeFeeQuote = {
  /** The screening contract's flat fee, in USDC; 0 for a whitelisted wallet. */
  screeningFee: bigint;
  /** The vault's percentage and flat fee on what reaches it, in USDC, at today's settings. */
  vaultFee: bigint;
  total: bigint;
  /** What the request is worth before fees, in USDC: the deposit itself, or the shares at today's
   *  price. */
  grossAssets: bigint;
  /** What the wallet is expected to receive at today's price and settings: vault shares for a
   *  deposit (what is left after fees, converted at today's share price), USDC for a withdrawal
   *  (what the shares are worth, less fees). */
  expectedReceived: bigint;
  /**
   * False when the contract taking the request would refuse it as worth no more than its fees. The vault weighs its own
   * fee on the request. The withdrawal screener weighs its flat fee and the vault's fee quoted on all the shares, before
   * the screening fee is taken from them, so it refuses some withdrawals whose `total` is under `grossAssets`
   * (dfi-vaults `UsdPrimeWithdrawalScreener.requestRedeem`). A deposit is held to `total` under its amount, which is
   * the vault's own rule on what reaches it.
   */
  worthMoreThanFees: boolean;
};

/**
 * The fees a request of `amount` is expected to pay, read from the lens's deposit quote
 * (`quoteDepositFee`), the vault's redemption quote (`quoteRedeemFee`) and the screener's flat fee, so
 * the page never keeps a copy of the fee formula. A deposit cannot be quoted without a lens of this
 * vault. A screened request reaches the vault less its screening fee: USDC for a deposit, and for a
 * withdrawal the fee taken in shares at today's price. The vault charges at
 * settlement and the screener at screening, so this is today's estimate; the request's maximum fee
 * protects the wallet from a change before then. It also reads what the request is expected to
 * receive: the shares the deposit's USDC after fees buys at today's price (`convertToShares`), or
 * the USDC the withdrawn shares are worth after fees, and whether the contract taking the request would refuse it as
 * worth no more than its fees (`worthMoreThanFees`).
 *
 * Plain version: this asks the contracts how much a request this size would pay in fees today, and
 * what you would get back for it at today's price.
 */
export function useUsdPrimeFeeQuote(
  entry: VaultEntry,
  state: UsdPrimeState | undefined,
  direction: 'deposit' | 'withdrawal',
  amount: bigint | undefined,
  screened: boolean
) {
  const client = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const request = [
    VAULT_QUERY_SCOPE,
    'usd-prime-fee-quote',
    chain.id,
    entry.address,
    entry.lens,
    direction,
    screened,
    amount?.toString(),
  ];
  const query = useQuery({
    queryKey: [
      ...request,
      state?.depositScreeningFee.toString(),
      state?.withdrawalScreeningFeeShares.toString(),
    ],
    queryFn: async (): Promise<UsdPrimeFeeQuote> => {
      if (client == null || amount == null || state == null) throw new Error('Nothing to quote.');
      const read = (functionName: string, args: readonly unknown[]) =>
        client.readContract({
          address: entry.address,
          abi: usdPrimeVaultAbi,
          functionName,
          args,
        } as unknown as Parameters<typeof client.readContract>[0]) as Promise<bigint>;
      if (direction === 'deposit') {
        const screeningFee = screened ? state.depositScreeningFee : 0n;
        const passed = amount > screeningFee ? amount - screeningFee : 0n;
        let vaultFee = 0n;
        if (passed > 0n) {
          const lens = await findOwnLens(queryClient, client, entry);
          if (lens == null) throw new Error('No lens of this vault to quote the deposit fee.');
          vaultFee = await client.readContract({
            address: lens,
            abi: usdPrimeLensAbi,
            functionName: 'quoteDepositFee',
            args: [passed],
          });
        }
        const total = screeningFee + vaultFee;
        const invested = amount > total ? amount - total : 0n;
        const expectedReceived = invested === 0n ? 0n : await read('convertToShares', [invested]);
        return {
          screeningFee,
          vaultFee,
          total,
          grossAssets: amount,
          expectedReceived,
          worthMoreThanFees: total < amount,
        };
      }
      const feeShares = screened ? state.withdrawalScreeningFeeShares : 0n;
      const passedShares = amount > feeShares ? amount - feeShares : 0n;
      const [grossAssets, vaultFee, vaultFeeOnAllShares] = await Promise.all([
        read('convertToAssets', [amount]),
        passedShares === 0n ? Promise.resolve(0n) : read('quoteRedeemFee', [passedShares]),
        screened ? read('quoteRedeemFee', [amount]) : undefined,
      ]);
      const screeningFee = screened ? state.withdrawalScreeningFee : 0n;
      const total = screeningFee + vaultFee;
      const expectedReceived = grossAssets > total ? grossAssets - total : 0n;
      const feesWeighed = screeningFee + (vaultFeeOnAllShares ?? vaultFee);
      return {
        screeningFee,
        vaultFee,
        total,
        grossAssets,
        expectedReceived,
        worthMoreThanFees: feesWeighed < grossAssets,
      };
    },
    enabled: client != null && state != null && amount != null && amount > 0n,
    refetchInterval: FEE_QUOTE_POLL_MS,
    staleTime: FEE_QUOTE_POLL_MS,
  });
  // The screening fee in shares moves with the share value, so the same request is quoted afresh as blocks go by. Only
  // the failure is kept from one to the next: a quote of an earlier share value must not price a request sent now.
  const { isError } = useSteadyRead(query, request);
  return { quote: query.data, isError };
}
