import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { formatGwei, parseUnits, WalletClient } from 'viem';
import { useAccount, useChainId, usePublicClient } from 'wagmi';

import IBackingPool from '@/abi/IBackingPool';
import { chain, chainId } from '@/constants/chain';
import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';

import { MustBigNumber } from '@/lib/numbers';
import { sleep } from '@/lib/sleep';
import { newTransactionToastId } from '@/lib/transactionToastId';
import { viewTransaction } from '@/lib/viewTransaction';

import { useEthereumPrice } from '../useEthereumPrice';
import { useAllAssetScaledReserves, useGetTotalScaledReserves } from './usePoolReserves';

type BurnStep = {
  type: 'network' | 'burn';
  execute: (signer: WalletClient) => Promise<{ success: boolean; error?: unknown }>;
};

export function useBurnSteps({ amount }: { amount: string }) {
  const walletChainId = useChainId();
  const { address } = useAccount();
  const client = usePublicClient({
    chainId,
  });

  async function getStepsForBurn() {
    const steps: BurnStep[] = [];
    const notifId = newTransactionToastId('burn');

    if (!address) {
      throw new Error('burnHook: No account address found');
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

    // The pool burns the caller's own DFiUSD and pays the coins out, so nothing is approved first.
    const amountBigInt = parseUnits(amount, BACKED_TOKEN.decimals);
    steps.push({
      type: 'burn',
      execute: async (signer: WalletClient) => {
        try {
          // Execute the burn
          const txHash = await signer.writeContract({
            address: RESERVE_MANAGER_ADDRESS,
            abi: IBackingPool,
            functionName: 'burn',
            args: [amountBigInt, false, '0x'],
            chain,
            account: address,
          });

          const receipt = await client!.waitForTransactionReceipt({ hash: txHash });
          if (receipt.status !== 'success') {
            throw new Error('burnHook: burn failed');
          }

          toast.success('Burn has been submitted', {
            id: notifId,
            action: viewTransaction(txHash),
          });

          return {
            success: true,
          };
        } catch (error) {
          console.error(error);
          toast.error('Burn has failed', {
            id: notifId,
          });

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
    enabled: !!client && !!address && amount.trim() !== '' && !Number.isNaN(Number(amount)),
    queryKey: ['burnSteps', address, amount],
    queryFn: getStepsForBurn,
  });
}

export function useSimulateBurn({ amount }: { amount: string }) {
  const { address } = useAccount();
  const { data: ethPrice } = useEthereumPrice();

  const client = usePublicClient({
    chainId,
  });

  async function simulateBurn() {
    if (!client || !address || amount.trim() === '') {
      throw new Error('simulateburnGivenIn: Invalid input');
    }

    const amountBigInt = parseUnits(amount, BACKED_TOKEN.decimals);

    const gas = await client.estimateContractGas({
      address: RESERVE_MANAGER_ADDRESS,
      abi: IBackingPool,
      functionName: 'burn',
      args: [amountBigInt, false, '0x'],
      account: address,
    });

    const networkCost = ethPrice.price
      ? MustBigNumber(formatGwei(gas)).times(ethPrice.price).toFixed(2)
      : undefined;

    return {
      amountIn: amount,
      networkCost,
    };
  }

  return useQuery({
    enabled: !!client && amount.trim() !== '',
    queryKey: ['simulateBurn', address, amount],
    queryFn: simulateBurn,
    staleTime: 20_000,
    refetchInterval: 20_000,
  });
}

export function useBurnWithdrawalAmounts({ burnAmount }: { burnAmount: string }) {
  const { totalScaledReserves } = useGetTotalScaledReserves();
  const { scaledReserves } = useAllAssetScaledReserves();

  return useMemo(() => {
    if (totalScaledReserves == null || scaledReserves == null) {
      return undefined;
    }

    return scaledReserves.map(({ amount, address, decimals, symbol }) => {
      const withdrawalAmount = MustBigNumber(burnAmount)
        .times(amount)
        .div(totalScaledReserves)
        .toFixed(4);

      return {
        address,
        decimals,
        symbol,
        withdrawalAmount,
      };
    });
  }, [burnAmount, totalScaledReserves, scaledReserves]);
}
