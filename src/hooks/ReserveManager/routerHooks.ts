import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  type Abi,
  type Address,
  erc20Abi,
  formatGwei,
  formatUnits,
  type Hash,
  maxUint256,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { useAccount, usePublicClient, useReadContracts } from 'wagmi';

import { chain, chainId } from '@/constants/chain';
import { MINT_BURN_ROUTER_ADDRESS } from '@/constants/contracts';
import { BACKED_TOKEN } from '@/constants/tokens';

import { useAppSelector } from '@/state/appTypes';
import { selectShouldAllowMaxApprovals } from '@/state/formSettingsSelector';

import { MustBigNumber } from '@/lib/numbers';
import { queryClient } from '@/lib/queryClient';
import { waitForTransactionConfirmation } from '@/lib/transactionReceipts';
import { newTransactionToastId } from '@/lib/transactionToastId';
import { deadlineFromChainTime } from '@/lib/uniswapUtils';
import { mayHaveBeenSent, SendOutcomeUnknownError, wasNeverSent } from '@/lib/vaults/steps';

import { useEthereumPrice } from '../useEthereumPrice';
import { useBurnPayout } from './burnPayout';
import {
  assetAmountsOf,
  burnMinOutputs,
  MINT_BURN_READS_SCOPE,
  mintMaxInputs,
  mostToPay,
} from './mintBurnLimits';
import { parseMintAmount, useMintRequirement } from './mintRequirement';
import { routerCallAbi } from './routerCallAbi';
import { useReserveAssets } from './useReserveAssets';

/**
 * Mint and redeem DFiUSD through the MintBurnRouter, on a network whose reserve is a v2 ReserveManagerV2 (the local
 * chain). Ported from v2-interface's `hooks/ReserveManager/mintHook.ts` and `burnHook.ts`, shaped like this app's
 * `hooks/BackingPool` hooks so the swap, mint and redeem screen (`design/AppScreen.tsx`) runs either the same way.
 *
 * Every send goes to the router, never to the reserve manager, with a limit per coin and a deadline 20 minutes of
 * chain time ahead. The limits come from a dry run of the same call made right before sending: a mint may take up to
 * 1% more of each coin than the dry run pulled, and never more than 1% over what the review showed; a redeem must pay
 * at least 1% less than the dry run paid, and never less than 1% under the review. Each call is checked against the
 * chain from the wallet before the wallet is asked, so a refusal is named before anything is signed.
 *
 * Plain version: minting asks your wallet to let the router use each coin, then mints. Right before sending, the app
 * tries the mint without sending it, and tells the router to refuse if it would take more than you were shown.
 * Redeeming works the same way the other way round.
 */

type RouterStep = {
  type: 'approve' | 'mint' | 'burn';
  execute: (signer: WalletClient) => Promise<{ success: boolean; error?: unknown }>;
};

/**
 * Empties the amounts and allowances every mint and burn is prepared from, drops the answers still on their way, and
 * reads again what is on screen. The amounts the page then shows, and the limits of the request it prepares from them,
 * are read after the one that stopped.
 */
const dropMintAndBurnReads = () =>
  queryClient.resetQueries({ queryKey: ['readContracts', { scopeKey: MINT_BURN_READS_SCOPE }] });

type Call = { address: Address; abi: Abi; functionName: string; args: readonly unknown[] };

/**
 * Simulates `call` from the sender, sends it with a quarter more gas than estimated, and waits for it to confirm. A
 * call's gas can change with the block it lands in, so it is sent with headroom.
 */
async function sendChecked({
  client,
  signer,
  account,
  call,
  description,
}: {
  client: PublicClient;
  signer: WalletClient;
  account: Address;
  call: Call;
  description: string;
}) {
  await client.simulateContract({ ...call, account } as unknown as Parameters<
    PublicClient['simulateContract']
  >[0]);
  const gasEstimate = await client.estimateContractGas({
    ...call,
    account,
  } as unknown as Parameters<PublicClient['estimateContractGas']>[0]);
  let hash: Hash;
  try {
    hash = await signer.writeContract({
      ...call,
      account,
      chain,
      gas: (gasEstimate * 125n) / 100n,
    } as unknown as Parameters<WalletClient['writeContract']>[0]);
  } catch (error) {
    throw wasNeverSent(error) ? error : new SendOutcomeUnknownError(description, error);
  }
  const receipt = await waitForTransactionConfirmation({ client, hash, description });
  if (receipt.status !== 'success') throw new Error(`${description} reverted on chain`);
  return receipt;
}

/** The deposit each basket coin makes to a mint, as the BackingPool hook's `useMintDepositAmounts` says it. */
export function useRouterMintDepositAmounts({ amount }: { amount: string }) {
  const { requirement } = useMintRequirement({ amount });
  const { reserveAssets } = useReserveAssets();
  return useMemo(() => {
    if (requirement == null) return undefined;
    return requirement.deposits.map((deposit) => ({
      address: deposit.assetAddress,
      decimals: deposit.decimals,
      symbol:
        reserveAssets?.find(
          (asset) => asset.address.toLowerCase() === deposit.assetAddress.toLowerCase()
        )?.symbol ?? deposit.assetAddress,
      depositAmount: formatUnits(deposit.amount, deposit.decimals),
    }));
  }, [requirement, reserveAssets]);
}

/** What each basket coin pays out for a redeem, as the BackingPool hook's `useBurnWithdrawalAmounts` says it. */
export function useRouterBurnWithdrawalAmounts({ burnAmount }: { burnAmount: string }) {
  const { payout } = useBurnPayout({ amount: burnAmount });
  return useMemo(
    () =>
      payout?.payouts.map((line) => ({
        address: line.assetAddress,
        decimals: line.decimals,
        symbol: line.symbol,
        withdrawalAmount: formatUnits(line.amount, line.decimals),
      })),
    [payout]
  );
}

/** The wallet requests of a mint. `isError` also when the amounts they are prepared from could not be read. */
export function useRouterMintSteps({ amount }: { amount: string }) {
  const { address } = useAccount();
  const client = usePublicClient({ chainId });
  const allowMaxApproval = useAppSelector(selectShouldAllowMaxApprovals);
  const { requirement, isError } = useMintRequirement({ amount });
  const { reserveAssets } = useReserveAssets();
  const router = MINT_BURN_ROUTER_ADDRESS;

  const allowances = useReadContracts({
    scopeKey: MINT_BURN_READS_SCOPE,
    contracts:
      address == null || router == null || requirement == null
        ? []
        : requirement.deposits.map(
            ({ assetAddress }) =>
              ({
                address: assetAddress,
                abi: erc20Abi,
                functionName: 'allowance',
                args: [address, router],
              }) as const
          ),
    query: { enabled: address != null && requirement != null, refetchInterval: 5_000 },
  });
  const standingAllowances = allowances.data?.map((read) =>
    read.status === 'success' ? (read.result as bigint) : undefined
  );

  const symbolOf = (asset: Address) =>
    reserveAssets?.find((reserve) => reserve.address.toLowerCase() === asset.toLowerCase())
      ?.symbol ?? asset;

  async function getStepsForMint(): Promise<RouterStep[]> {
    if (address == null || client == null || router == null || requirement == null) {
      throw new Error('The mint is not ready to build.');
    }
    const notifId = newTransactionToastId('mint');
    const reviewedInputs = requirement.deposits.map(({ assetAddress, amount: pulled }) => ({
      assetAddress,
      amount: pulled,
    }));

    const approve = async (signer: WalletClient, asset: Address, amountNeeded: bigint) => {
      await sendChecked({
        client,
        signer,
        account: address,
        call: {
          address: asset,
          abi: erc20Abi,
          functionName: 'approve',
          args: [router, allowMaxApproval ? maxUint256 : amountNeeded],
        },
        description: `your ${symbolOf(asset)} approval`,
      });
      toast.success(`${symbolOf(asset)} approval confirmed`, { id: notifId });
      queryClient.invalidateQueries({ queryKey: allowances.queryKey });
    };

    // Each approval is sized to the most the mint may take of a coin, so a mint the limits allow never fails on the
    // approval. An allowance that did not read counts as not enough.
    const steps: RouterStep[] = requirement.deposits
      .filter(
        (deposit, index) =>
          standingAllowances?.[index] == null ||
          standingAllowances[index]! < mostToPay(deposit.amount)
      )
      .map((deposit) => ({
        type: 'approve' as const,
        execute: async (signer: WalletClient) => {
          try {
            await approve(signer, deposit.assetAddress, mostToPay(deposit.amount));
            return { success: true };
          } catch (error) {
            console.error(error);
            toast.error(`${symbolOf(deposit.assetAddress)} approval failed`, { id: notifId });
            return { success: false, error };
          }
        },
      }));

    steps.push({
      type: 'mint',
      execute: async (signer: WalletClient) => {
        try {
          // The allowances as they stand now, not as last polled: one lowered since is approved again first.
          for (const deposit of requirement.deposits) {
            const standing = await client.readContract({
              address: deposit.assetAddress,
              abi: erc20Abi,
              functionName: 'allowance',
              args: [address, router],
            });
            if (standing < mostToPay(deposit.amount)) {
              await approve(signer, deposit.assetAddress, mostToPay(deposit.amount));
            }
          }
          // A dry run with no limits says what the mint would pull now; the limits are set from it.
          const deadline = await deadlineFromChainTime(client);
          const dryRun = await client.simulateContract({
            address: router,
            abi: routerCallAbi,
            functionName: 'mint',
            args: [requirement.mintAmount, [], deadline],
            account: address,
          });
          const pulledNow = assetAmountsOf(dryRun.result);
          if (pulledNow == null) throw new Error('The mint dry run returned no amounts.');
          await sendChecked({
            client,
            signer,
            account: address,
            call: {
              address: router,
              abi: routerCallAbi,
              functionName: 'mint',
              args: [
                requirement.mintAmount,
                mintMaxInputs({ simulated: pulledNow, reviewed: reviewedInputs }),
                deadline,
              ],
            },
            description: 'your mint',
          });
          await queryClient.invalidateQueries();
          toast.success('Mint complete', { id: notifId });
          return { success: true };
        } catch (error) {
          console.error(error);
          toast.error(mayHaveBeenSent(error) ? 'Mint may have been sent' : 'Mint has failed', {
            id: notifId,
          });
          // Here and not on the screen, which the person may have left while the mint was waiting.
          dropMintAndBurnReads();
          return { success: false, error };
        }
      },
    });
    return steps;
  }

  const steps = useQuery({
    enabled: client != null && address != null && requirement != null && standingAllowances != null,
    queryKey: [
      'routerMintSteps',
      address,
      allowMaxApproval,
      requirement?.mintAmount.toString(),
      requirement?.deposits.map((deposit) => deposit.amount.toString()).join(','),
      standingAllowances?.map(String).join(','),
    ],
    queryFn: getStepsForMint,
  });
  return { ...steps, isError: steps.isError || isError };
}

/** The wallet requests of a redemption. `isError` also when the amounts they are prepared from could not be read. */
export function useRouterBurnSteps({ amount }: { amount: string }) {
  const { address } = useAccount();
  const client = usePublicClient({ chainId });
  const allowMaxApproval = useAppSelector(selectShouldAllowMaxApprovals);
  const { payout, isError } = useBurnPayout({ amount });
  const router = MINT_BURN_ROUTER_ADDRESS;

  const allowance = useReadContracts({
    scopeKey: MINT_BURN_READS_SCOPE,
    contracts:
      address == null || router == null
        ? []
        : [
            {
              address: BACKED_TOKEN.address,
              abi: erc20Abi,
              functionName: 'allowance',
              args: [address, router],
            } as const,
          ],
    query: { enabled: address != null, refetchInterval: 5_000 },
  });
  const standingAllowance =
    allowance.data?.[0]?.status === 'success' ? (allowance.data[0].result as bigint) : undefined;

  async function getStepsForBurn(): Promise<RouterStep[]> {
    if (address == null || client == null || router == null || payout == null) {
      throw new Error('The redeem is not ready to build.');
    }
    const notifId = newTransactionToastId('burn');
    const burnAmount = payout.burnAmount;
    const reviewedOutputs = payout.payouts.map(({ assetAddress, amount: paid }) => ({
      assetAddress,
      amount: paid,
    }));

    const approve = async (signer: WalletClient) => {
      await sendChecked({
        client,
        signer,
        account: address,
        call: {
          address: BACKED_TOKEN.address,
          abi: erc20Abi,
          functionName: 'approve',
          args: [router, allowMaxApproval ? maxUint256 : burnAmount],
        },
        description: 'your DFiUSD approval',
      });
      toast.success('DFiUSD approval confirmed', { id: notifId });
      queryClient.invalidateQueries({ queryKey: allowance.queryKey });
    };

    const steps: RouterStep[] = [];
    if (standingAllowance == null || standingAllowance < burnAmount) {
      steps.push({
        type: 'approve',
        execute: async (signer: WalletClient) => {
          try {
            await approve(signer);
            return { success: true };
          } catch (error) {
            console.error(error);
            toast.error('DFiUSD approval failed', { id: notifId });
            return { success: false, error };
          }
        },
      });
    }
    steps.push({
      type: 'burn',
      execute: async (signer: WalletClient) => {
        try {
          const standing = await client.readContract({
            address: BACKED_TOKEN.address,
            abi: erc20Abi,
            functionName: 'allowance',
            args: [address, router],
          });
          if (standing < burnAmount) await approve(signer);
          // A dry run with no limits says what the redeem would pay now; the limits are set from it.
          const deadline = await deadlineFromChainTime(client);
          const dryRun = await client.simulateContract({
            address: router,
            abi: routerCallAbi,
            functionName: 'burn',
            args: [burnAmount, false, [], deadline],
            account: address,
          });
          const paidNow = assetAmountsOf(dryRun.result);
          if (paidNow == null) throw new Error('The redeem dry run returned no amounts.');
          await sendChecked({
            client,
            signer,
            account: address,
            call: {
              address: router,
              abi: routerCallAbi,
              functionName: 'burn',
              args: [
                burnAmount,
                false,
                burnMinOutputs({ simulated: paidNow, reviewed: reviewedOutputs }),
                deadline,
              ],
            },
            description: 'your redemption',
          });
          await queryClient.invalidateQueries();
          toast.success('Redemption complete', { id: notifId });
          return { success: true };
        } catch (error) {
          console.error(error);
          toast.error(
            mayHaveBeenSent(error) ? 'Redemption may have been sent' : 'Redemption has failed',
            { id: notifId }
          );
          dropMintAndBurnReads();
          return { success: false, error };
        }
      },
    });
    return steps;
  }

  const steps = useQuery({
    enabled: client != null && address != null && payout != null && allowance.data != null,
    queryKey: [
      'routerBurnSteps',
      address,
      allowMaxApproval,
      payout?.burnAmount.toString(),
      payout?.payouts.map((line) => line.amount.toString()).join(','),
      standingAllowance?.toString(),
    ],
    queryFn: getStepsForBurn,
  });
  return { ...steps, isError: steps.isError || isError };
}

/**
 * The network cost of a router mint or redeem, worked out as the BackingPool hooks do. Estimated without limits; until
 * the coins are approved to the router the estimate fails and the screen shows no cost.
 */
function useRouterNetworkCost(kind: 'mint' | 'burn', amount: string) {
  const { address } = useAccount();
  const client = usePublicClient({ chainId });
  const { data: ethPrice } = useEthereumPrice();
  const router = MINT_BURN_ROUTER_ADDRESS;
  const parsed = parseMintAmount(amount);

  return useQuery({
    enabled: client != null && address != null && router != null && parsed != null,
    queryKey: ['routerNetworkCost', kind, address, amount, ethPrice?.price],
    queryFn: async () => {
      const deadline = await deadlineFromChainTime(client!);
      const gas = await client!.estimateContractGas({
        address: router!,
        abi: routerCallAbi,
        account: address!,
        ...(kind === 'mint'
          ? { functionName: 'mint', args: [parsed!, [], deadline] }
          : { functionName: 'burn', args: [parsed!, false, [], deadline] }),
      } as unknown as Parameters<PublicClient['estimateContractGas']>[0]);
      const networkCost = ethPrice?.price
        ? MustBigNumber(formatGwei(gas)).times(ethPrice.price).toFixed(2)
        : undefined;
      return { amountIn: amount, networkCost };
    },
    staleTime: 20_000,
    refetchInterval: 20_000,
    retry: false,
  });
}

export const useRouterSimulateMint = ({ amount }: { amount: string }) =>
  useRouterNetworkCost('mint', amount);
export const useRouterSimulateBurn = ({ amount }: { amount: string }) =>
  useRouterNetworkCost('burn', amount);
