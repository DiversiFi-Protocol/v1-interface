import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  type Address,
  erc20Abi,
  formatGwei,
  formatUnits,
  type Hash,
  isAddressEqual,
  type Log,
  maxUint160,
  maxUint256,
  parseEventLogs,
  parseUnits,
  WalletClient,
} from 'viem';
import { useAccount, useChainId, usePublicClient } from 'wagmi';

import Permit2Abi from '@/abi/permit2';
import { chain, chainId } from '@/constants/chain';
import {
  PERMIT2_ADDRESS,
  RECORDED_SWAP_POOLS,
  UNISWAP_V4_ROUTER_ADDRESS,
} from '@/constants/contracts';
import { SupportedAsset } from '@/constants/tokens';

import { useAppSelector } from '@/state/appTypes';
import { selectShouldAllowMaxApprovals } from '@/state/formSettingsSelector';

import { MustBigNumber } from '@/lib/numbers';
import { queryClient } from '@/lib/queryClient';
import { sleep } from '@/lib/sleep';
import { waitForTransactionConfirmation } from '@/lib/transactionReceipts';
import { newTransactionToastId } from '@/lib/transactionToastId';
import {
  PERMIT2_APPROVAL_LIFETIME_SECONDS,
  chainTimeNow,
  deadlineFromChainTime,
  prepareQuoteAlongRoute,
  prepareQuoteExactInputSingle,
  prepareSwapAlongRoute,
  prepareSwapExactInputSingle,
  recordedSwapRoute,
  routeFeePercent,
} from '@/lib/uniswapUtils';
import { mayHaveBeenSent, SendOutcomeUnknownError, wasNeverSent } from '@/lib/vaults/steps';
import { viewTransaction } from '@/lib/viewTransaction';

import { hasReadFailed, useSteadyRead } from '../steadyRead';
import { useEthereumPrice } from '../useEthereumPrice';

/**
 * How far below its quote a swap may still be filled, in basis points: 0.05%. A trade in the same direction that lands
 * between the quote and the swap lowers what the swap pays, so a swap sent for exactly its quote reverts.
 */
export const SWAP_TOLERANCE_BPS = 5n;

/** Rounded down, so the limit is never tighter than the tolerance says. */
const leastToReceive = (quotedAmountOut: bigint) =>
  (quotedAmountOut * (10_000n - SWAP_TOLERANCE_BPS)) / 10_000n;

/** What `account` was sent of `coin` in one transaction, from the coin's own record of its transfers. */
const amountArrived = (logs: Log[], coin: Address, account: Address) =>
  parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', args: { to: account }, logs })
    .filter((transfer) => isAddressEqual(transfer.address, coin))
    .reduce((total, transfer) => total + transfer.args.value, 0n);

type SwapStep = {
  type: 'network' | 'approve' | 'approve-permit2' | 'swap';
  /** `received`, from the swap step only, is what the mined swap paid, in the bought coin's own units. */
  execute: (
    signer: WalletClient
  ) => Promise<{ success: boolean; error?: unknown; received?: bigint }>;
  /** The least the prepared swap accepts, on the swap step only, so the screen can state exactly what is sent. */
  minAmountOut?: bigint;
};

const SWAP_QUOTE_KEY = 'swapQuote';
const SWAP_STEPS_KEY = 'swapSteps';

/**
 * Empties every quote and every prepared swap the app holds, drops the answers still on their way, and reads again what
 * is on screen. Marking them out of date instead would keep the old amounts on screen until the new ones arrive.
 */
const dropQuotesAndSteps = () => {
  queryClient.resetQueries({ queryKey: [SWAP_QUOTE_KEY] });
  queryClient.resetQueries({ queryKey: [SWAP_STEPS_KEY] });
};

const noRecordedRoute = (): never => {
  throw new Error('No recorded pool route joins these two coins.');
};

export function useSwapSteps({
  assetIn,
  assetOut,
  amount,
  minAmountOut,
}: {
  assetIn: SupportedAsset;
  assetOut: SupportedAsset;
  amount: string;
  /** Undefined until there is a quote; no steps are prepared without one. */
  minAmountOut: bigint | undefined;
}) {
  const { address: assetInAddress, decimals: assetInDecimals } = assetIn;
  const { address: assetOutAddress } = assetOut;
  const allowMaxApproval = useAppSelector(selectShouldAllowMaxApprovals);
  const walletChainId = useChainId();
  const { address } = useAccount();
  const client = usePublicClient({
    chainId,
  });

  async function getStepsForSwap() {
    const steps: SwapStep[] = [];
    const notifId = newTransactionToastId('swap');

    if (!address) {
      throw new Error('swapHook: No account address found');
    }
    if (minAmountOut == null) {
      throw new Error('swapHook: No quote to take the least amount from');
    }

    // Step 1. Check network
    if (walletChainId !== chainId) {
      steps.push({
        type: 'network',
        execute: async (signer: WalletClient) => {
          try {
            await signer.switchChain({
              id: chainId,
            });
            // Wait for the chain to be switched
            await sleep(2_000);

            return {
              success: true,
            };
          } catch {
            try {
              await signer.addChain({
                chain,
              });
              // Wait for external wallet to update chains
              await sleep(2_000);

              return {
                success: true,
              };
            } catch (error) {
              console.error(error);
              toast.error('Failed to switch network', {
                id: notifId,
                duration: Infinity,
              });

              return {
                success: false,
                error,
              };
            }
          }
        },
      });
    }

    // Step 2. Token Approval
    const allowance = await client!.readContract({
      address: assetInAddress,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [address, PERMIT2_ADDRESS],
    });

    const amountBigInt = parseUnits(amount, assetInDecimals);

    if (allowance < amountBigInt) {
      steps.push({
        type: 'approve',
        execute: async (signer: WalletClient) => {
          try {
            const txHash = await signer.writeContract({
              address: assetInAddress,
              abi: erc20Abi,
              functionName: 'approve',
              args: [PERMIT2_ADDRESS, allowMaxApproval ? maxUint256 : amountBigInt],
              chain,
              account: address,
            });

            const receipt = await client!.waitForTransactionReceipt({ hash: txHash });
            if (receipt.status !== 'success') {
              throw new Error('swapHook: Approval failed');
            }

            toast.success('Token approval has been submitted', {
              id: notifId,
              action: viewTransaction(txHash),
            });

            return {
              success: true,
            };
          } catch (error) {
            console.error(error);
            toast.error('Token approval has failed', {
              id: notifId,
              duration: Infinity,
            });

            return {
              success: false,
              error,
            };
          }
        },
      });
    }

    // Step 3. Permit2 Approval
    const permit2Allowance = await client!.readContract({
      address: PERMIT2_ADDRESS,
      abi: Permit2Abi,
      functionName: 'allowance',
      args: [address, assetInAddress, UNISWAP_V4_ROUTER_ADDRESS],
    });

    const [permit2Amount, expiration] = permit2Allowance;

    // On a network with recorded pools (the local chain), times are counted on the chain's clock, which can run days
    // away from the browser's, and an approval lasts 30 days, as in v2-interface. Ethereum keeps a year from now.
    const nowSeconds =
      RECORDED_SWAP_POOLS != null ? Number(await chainTimeNow(client!)) : Date.now() / 1000;
    const yearInSeconds = 365 * 24 * 60 * 60;
    const expirationToSet =
      RECORDED_SWAP_POOLS != null
        ? Math.floor(nowSeconds + Number(PERMIT2_APPROVAL_LIFETIME_SECONDS))
        : Math.floor(nowSeconds + yearInSeconds); // Set to 1 year from now

    // convert uint256 to uint160
    if (amountBigInt > maxUint160) {
      toast.error('Swap amount exceeds max uint160', {
        id: notifId,
        duration: Infinity,
      });
      return;
    }

    const amountUint160 = BigInt.asUintN(160, amountBigInt);

    if (expiration < nowSeconds || permit2Amount < amountUint160) {
      steps.push({
        type: 'approve-permit2',
        execute: async (signer: WalletClient) => {
          try {
            const txHash = await signer.writeContract({
              address: PERMIT2_ADDRESS,
              abi: Permit2Abi,
              functionName: 'approve',
              args: [
                assetInAddress,
                UNISWAP_V4_ROUTER_ADDRESS,
                allowMaxApproval ? maxUint160 : amountUint160,
                expirationToSet,
              ],
              chain,
              account: address,
            });

            const receipt = await client!.waitForTransactionReceipt({ hash: txHash });
            if (receipt.status !== 'success') {
              throw new Error('swapHook: Uniswap Permit2 approval failed');
            }

            toast.success('Uniswap Permit2 approval has been submitted', {
              id: notifId,
              action: viewTransaction(txHash),
            });

            return {
              success: true,
            };
          } catch (error) {
            console.error(error);
            toast.error('Uniswap Permit2 approval has failed', {
              id: notifId,
              duration: Infinity,
            });

            return {
              success: false,
              error,
            };
          }
        },
      });
    }

    // Step 4. Swap
    const route =
      RECORDED_SWAP_POOLS != null
        ? recordedSwapRoute(assetInAddress, assetOutAddress, RECORDED_SWAP_POOLS)
        : undefined;
    const swapData =
      RECORDED_SWAP_POOLS != null
        ? prepareSwapAlongRoute({
            caller: address,
            chain,
            inputToken: assetInAddress,
            exactInput: amountBigInt,
            minimumOutput: minAmountOut,
            deadline: await deadlineFromChainTime(client!),
            route: route ?? noRecordedRoute(),
          })
        : prepareSwapExactInputSingle({
            caller: address,
            chain,
            inputToken: assetInAddress,
            outputToken: assetOutAddress,
            exactInput: amountBigInt,
            minimumOutput: minAmountOut,
          });

    steps.push({
      type: 'swap',
      minAmountOut,
      execute: async (signer: WalletClient) => {
        try {
          // A trade landing first can also make the swap cost more gas than estimated, so it is sent with headroom.
          const gasEstimate = await client!.estimateContractGas(swapData);
          let txHash: Hash;
          try {
            txHash = await signer.writeContract({
              ...swapData,
              gas: (gasEstimate * 125n) / 100n,
            });
          } catch (error) {
            throw wasNeverSent(error) ? error : new SendOutcomeUnknownError('your swap', error);
          }

          const receipt = await waitForTransactionConfirmation({
            client: client!,
            hash: txHash,
            description: 'your swap',
          });
          if (receipt.status !== 'success') {
            throw new Error('swapHook: Swap failed');
          }

          toast.success('Swap has been submitted', {
            id: notifId,
            action: viewTransaction(txHash),
          });

          return {
            success: true,
            received: amountArrived(receipt.logs, assetOutAddress, address),
          };
        } catch (error) {
          console.error(error);
          toast.error(mayHaveBeenSent(error) ? 'Swap may have been sent' : 'Swap has failed', {
            id: notifId,
          });
          // Here and not on the screen, which the person may have left while the swap was waiting.
          dropQuotesAndSteps();

          return {
            success: false,
            error,
          };
        }
      },
    });

    return steps;
  }

  return useQuery({
    enabled: !!client && !!address && amount.trim() !== '' && minAmountOut != null,
    // The least is part of the key, so steps prepared for an earlier quote are never offered beside a newer one. As text,
    // because a query key cannot hold a bigint.
    queryKey: [
      SWAP_STEPS_KEY,
      assetInAddress,
      assetOutAddress,
      address,
      amount,
      minAmountOut?.toString(),
    ],
    queryFn: getStepsForSwap,
    refetchInterval: 10_000,
    staleTime: 10_000,
  });
}

/**
 * The pool fee a swap of `assetIn` for `assetOut` pays, known before any quote: one 0.01% pool on Ethereum, the
 * recorded route's pools on a network with recorded pools. Undefined when no recorded route joins the two.
 */
export function plannedSwapFee(
  assetIn: SupportedAsset,
  assetOut: SupportedAsset
): { feePercent: number; poolCount: number } | undefined {
  if (RECORDED_SWAP_POOLS == null) return { feePercent: 0.01, poolCount: 1 };
  const route = recordedSwapRoute(assetIn.address, assetOut.address, RECORDED_SWAP_POOLS);
  return route && { feePercent: routeFeePercent(route), poolCount: route.hops.length };
}

export function useGetSwapQuote({
  assetIn,
  assetOut,
  amount,
}: {
  assetIn: SupportedAsset;
  assetOut: SupportedAsset;
  amount: string;
}) {
  const { data: ethPrice } = useEthereumPrice();
  const client = usePublicClient({
    chainId,
  });

  async function getQuote() {
    if (!client || amount.trim() === '') {
      throw new Error('simulateSwapGivenIn: Invalid input');
    }

    const exactInput = parseUnits(amount, assetIn.decimals);
    // Ethereum swaps each coin in its own 0.01% pool against DFiUSD; a network with recorded pools routes through them.
    const route =
      RECORDED_SWAP_POOLS != null
        ? (recordedSwapRoute(assetIn.address, assetOut.address, RECORDED_SWAP_POOLS) ??
          noRecordedRoute())
        : undefined;
    const quoteReadParams =
      route != null
        ? prepareQuoteAlongRoute({ inputToken: assetIn.address, exactInput, route })
        : prepareQuoteExactInputSingle({
            inputToken: assetIn.address,
            outputToken: assetOut.address,
            exactInput,
          });
    const feePercent = route != null ? routeFeePercent(route) : 0.01;

    const quote = await client.readContract(quoteReadParams);
    const [amountOutBigInt, gasUsedBigInt] = quote as [bigint, bigint];
    const amountOut = formatUnits(amountOutBigInt, assetOut.decimals);

    const networkCost = ethPrice?.price
      ? MustBigNumber(formatGwei(gasUsedBigInt)).times(ethPrice.price).toFixed(2)
      : undefined;

    return {
      amountIn: amount,
      assetIn,
      amountOut,
      assetOut,
      networkCost,
      fee: MustBigNumber(amountOut)
        .times(feePercent / 100)
        .toFixed(2),
      /** The pools' fee in percent, summed over the route: 0.01 for one 0.01% pool. */
      feePercent,
      /** How many pools the swap passes through. */
      poolCount: route?.hops.length ?? 1,
      leastAmountOut: leastToReceive(amountOutBigInt),
    };
  }

  const queryKey = [SWAP_QUOTE_KEY, assetIn.address, assetOut.address, amount];
  const query = useQuery({
    enabled: !!client && amount.trim() !== '',
    queryKey,
    queryFn: getQuote,
    staleTime: 20_000,
    refetchInterval: 20_000,
  });
  const { error } = useSteadyRead(query, queryKey);
  const isError = hasReadFailed(query);
  // Its error is kept with its failure, because the form words a refusal by the pool and an unanswered read apart. Its
  // amounts are not: a stopped swap empties the quote (`dropQuotesAndSteps`), and the old ones must go with it.
  return { data: query.data, isError, error: isError ? error : null };
}
