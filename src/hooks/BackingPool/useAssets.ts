import { useReadContracts } from 'wagmi';

import IBackingPool from '@/abi/IBackingPool';
import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import { SUPPORTED_RESERVE_ASSETS } from '@/constants/tokens';

function getAssetBalanceContracts() {
  return SUPPORTED_RESERVE_ASSETS.map(
    (asset) =>
      ({
        address: RESERVE_MANAGER_ADDRESS,
        abi: IBackingPool,
        functionName: 'getAssetParams',
        args: [asset.address],
      }) as const
  );
}

/** Each asset's target share of the v1 BackingPool's fixed basket, undefined for one whose read failed. */
export function useGetAssetParamsForAllAssets() {
  return useReadContracts({
    contracts: getAssetBalanceContracts(),
    query: {
      select: (data) => {
        return data.map(({ result, status }) => {
          if (status === 'success') {
            return {
              ...result,
              targetAllocation: Number(result.targetAllocation) / 2 ** 88,
            };
          }

          return undefined;
        });
      },
    },
  });
}
