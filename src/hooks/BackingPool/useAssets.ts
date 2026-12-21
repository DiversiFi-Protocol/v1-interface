import { useReadContracts } from 'wagmi';

import IBackingPool from '@/abi/IBackingPool';
import { RESERVE_MANAGER_ADDRESS } from '@/constants/contracts';
import { SUPPORTED_RESERVE_ASSETS, type SupportedAsset } from '@/constants/tokens';

function getAssetBalanceContracts(assets: readonly SupportedAsset[]) {
  return assets.map(
    (asset) =>
      ({
        address: RESERVE_MANAGER_ADDRESS,
        abi: IBackingPool,
        functionName: 'getAssetParams',
        args: [asset.address],
      }) as const
  );
}

/**
 * Each asset's target share of the basket. Both the v1 BackingPool and the v2 reserve manager answer
 * `getAssetParams` with the same tuple; `assets` is the fixed basket by default and the live one on v2.
 */
export function useGetAssetParamsForAllAssets(
  assets: readonly SupportedAsset[] = SUPPORTED_RESERVE_ASSETS
) {
  return useReadContracts({
    contracts: getAssetBalanceContracts(assets),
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
