/**
 * DiversiFi's ReserveManagerV2, which holds DFiUSD's reserve basket on the local chain. Copied whole from
 * v2-interface's `src/abi/reserveManager.ts`, which syncs it from the contracts; take a new copy from there rather
 * than editing it here.
 */
export const reserveManagerAbi = [
  {
    type: 'constructor',
    inputs: [
      {
        name: '_admin',
        type: 'address',
        internalType: 'address',
      },
      {
        name: '_maintainer',
        type: 'address',
        internalType: 'address',
      },
      {
        name: '_indexToken',
        type: 'address',
        internalType: 'address',
      },
      {
        name: '_mintFeeQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: '_burnFeeQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: '_maxReserves',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: '_assetParams',
        type: 'tuple[]',
        internalType: 'struct AssetParams[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'targetAllocationQ88',
            type: 'uint88',
            internalType: 'uint88',
          },
          {
            name: 'decimals',
            type: 'uint8',
            internalType: 'uint8',
          },
        ],
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'ADMIN_ROLE',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'ALLOCATOR_ROLE',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'DECIMAL_SCALE',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint8',
        internalType: 'uint8',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'DEFAULT_ADMIN_ROLE',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'MAINTAINER_ROLE',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'approvePortfolioManager',
    inputs: [
      {
        name: 'portfolioManagerAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'leverageQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'burn',
    inputs: [
      {
        name: '_burnAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: '_unsafe',
        type: 'bool',
        internalType: 'bool',
      },
      {
        name: '_forwardData',
        type: 'bytes',
        internalType: 'bytes',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'burnCollateral',
    inputs: [
      {
        name: '_burnAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'collateralScaledOf',
    inputs: [
      {
        name: '_portfolioManager',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'depositCollateral',
    inputs: [
      {
        name: '_amountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'drawLimitBpsOf',
    inputs: [
      {
        name: '_portfolioManager',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'drawReserves',
    inputs: [
      {
        name: '_drawAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'outputs',
        type: 'tuple[]',
        internalType: 'struct AssetAmount[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'amount',
            type: 'uint256',
            internalType: 'uint256',
          },
        ],
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'drawnScaledOf',
    inputs: [
      {
        name: '_portfolioManager',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getAllowUnsafeBurn',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getAssetParams',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'tuple',
        internalType: 'struct AssetParams',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'targetAllocationQ88',
            type: 'uint88',
            internalType: 'uint88',
          },
          {
            name: 'decimals',
            type: 'uint8',
            internalType: 'uint8',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getAvailableReservesScaled',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getBurnFeeQ96',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getCompoundingMintFeeQ96',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getCurrentAssetParams',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'tuple[]',
        internalType: 'struct AssetParams[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'targetAllocationQ88',
            type: 'uint88',
            internalType: 'uint88',
          },
          {
            name: 'decimals',
            type: 'uint8',
            internalType: 'uint8',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getEverApprovedPortfolioManagerCount',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getEverApprovedPortfolioManagers',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'address[]',
        internalType: 'address[]',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getIndexToken',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'address',
        internalType: 'address',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getIsMintEnabled',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getIsSwapEnabled',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getMaxBasketAssetDecimals',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getMaxReserves',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getMinBasketAssetDecimals',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'pure',
  },
  {
    type: 'function',
    name: 'getMintFeeQ96',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getReserveFloorBps',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getRoleAdmin',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getSpecificReservesScaled',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getSurplus',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'int256',
        internalType: 'int256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getTargetAssetParams',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'tuple[]',
        internalType: 'struct AssetParams[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'targetAllocationQ88',
            type: 'uint88',
            internalType: 'uint88',
          },
          {
            name: 'decimals',
            type: 'uint8',
            internalType: 'uint8',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getTotalReservesScaled',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getTreasury',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'address',
        internalType: 'address',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'grantRole',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        internalType: 'bytes32',
      },
      {
        name: 'account',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'hasRole',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        internalType: 'bytes32',
      },
      {
        name: 'account',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'isApprovedPortfolioManager',
    inputs: [
      {
        name: '_portfolioManager',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'isEligibleBasketAsset',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'leverageOfQ96',
    inputs: [
      {
        name: '_portfolioManager',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'mint',
    inputs: [
      {
        name: '_mintAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: '_forwardData',
        type: 'bytes',
        internalType: 'bytes',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'portfolioDrawnScaled',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'previewReturnReserves',
    inputs: [
      {
        name: 'returnAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'inputs',
        type: 'tuple[]',
        internalType: 'struct AssetAmount[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'amount',
            type: 'uint256',
            internalType: 'uint256',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'renounceRole',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        internalType: 'bytes32',
      },
      {
        name: 'callerConfirmation',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'repayDrawWithIndex',
    inputs: [
      {
        name: '_repayAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'returnReserves',
    inputs: [
      {
        name: '_returnAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'inputs',
        type: 'tuple[]',
        internalType: 'struct AssetAmount[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'amount',
            type: 'uint256',
            internalType: 'uint256',
          },
        ],
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'revokePortfolioManager',
    inputs: [
      {
        name: 'portfolioManagerAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'revokeRole',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        internalType: 'bytes32',
      },
      {
        name: 'account',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setAllowUnsafeBurn',
    inputs: [
      {
        name: '_allowUnsafeBurn',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setBurnFeeQ96',
    inputs: [
      {
        name: '_burnFeeQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setDrawLimitBps',
    inputs: [
      {
        name: 'portfolioManagerAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'drawLimitBps',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setIsEligibleBasketAsset',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'isEligible',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setIsMintEnabled',
    inputs: [
      {
        name: '_isMintEnabled',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setIsSwapEnabled',
    inputs: [
      {
        name: '_isSwapEnabled',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setMaxReserves',
    inputs: [
      {
        name: '_maxReserves',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setMintFeeQ96',
    inputs: [
      {
        name: '_mintFeeQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setReserveFloorBps',
    inputs: [
      {
        name: '_reserveFloorBps',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setTargetAssetParams',
    inputs: [
      {
        name: '_params',
        type: 'tuple[]',
        internalType: 'struct AssetParams[]',
        components: [
          {
            name: 'assetAddress',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'targetAllocationQ88',
            type: 'uint88',
            internalType: 'uint88',
          },
          {
            name: 'decimals',
            type: 'uint8',
            internalType: 'uint8',
          },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setTreasury',
    inputs: [
      {
        name: 'treasuryAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'supportsInterface',
    inputs: [
      {
        name: 'interfaceId',
        type: 'bytes4',
        internalType: 'bytes4',
      },
    ],
    outputs: [
      {
        name: '',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'swapTowardsTarget',
    inputs: [
      {
        name: '_asset',
        type: 'address',
        internalType: 'address',
      },
      {
        name: '_delta',
        type: 'int256',
        internalType: 'int256',
      },
    ],
    outputs: [
      {
        name: 'reservesTransfer',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'indexTransfer',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'sweepSurplus',
    inputs: [
      {
        name: 'amountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'withdrawCollateral',
    inputs: [
      {
        name: '_amountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'event',
    name: 'AllowUnsafeBurnChange',
    inputs: [
      {
        name: 'allowUnsafeBurn',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'AssetRetired',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'dustWrittenOffScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'BasketAssetEligibilityChange',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'isEligible',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'Burn',
    inputs: [
      {
        name: 'recipient',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'burnAmount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'scaledReserves',
        type: 'uint256[]',
        indexed: false,
        internalType: 'uint256[]',
      },
      {
        name: 'feesPaid',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'BurnFeeChange',
    inputs: [
      {
        name: 'burnFeeQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'CollateralBurned',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'burnedScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalCollateralScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalDrawnScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'CollateralDeposited',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'amountScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalCollateralScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'CollateralWithdrawn',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'amountScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalCollateralScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'DrawLimitChange',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'drawLimitBps',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'DrawRepaidWithIndex',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'repaidScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalDrawnScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'IsMintEnabledChange',
    inputs: [
      {
        name: 'isMintEnabled',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'IsSwapEnabledChange',
    inputs: [
      {
        name: 'isSwapEnabled',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'MaxReservesChange',
    inputs: [
      {
        name: 'maxReserves',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'blockTime',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'Mint',
    inputs: [
      {
        name: 'recipient',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'mintAmount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'scaledReserves',
        type: 'uint256[]',
        indexed: false,
        internalType: 'uint256[]',
      },
      {
        name: 'feesPaid',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'MintFeeChange',
    inputs: [
      {
        name: 'mintFeeQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'compoundingMintFeeQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'PortfolioManagerApproved',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'leverageQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'PortfolioManagerRevoked',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'ReserveFloorChange',
    inputs: [
      {
        name: 'reserveFloorBps',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'ReservesDrawn',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'drawnScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalDrawnScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'scaledReserves',
        type: 'uint256[]',
        indexed: false,
        internalType: 'uint256[]',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'ReservesReturned',
    inputs: [
      {
        name: 'portfolioManager',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'returnedScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalDrawnScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'scaledReserves',
        type: 'uint256[]',
        indexed: false,
        internalType: 'uint256[]',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'RoleAdminChanged',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        indexed: true,
        internalType: 'bytes32',
      },
      {
        name: 'previousAdminRole',
        type: 'bytes32',
        indexed: true,
        internalType: 'bytes32',
      },
      {
        name: 'newAdminRole',
        type: 'bytes32',
        indexed: true,
        internalType: 'bytes32',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'RoleGranted',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        indexed: true,
        internalType: 'bytes32',
      },
      {
        name: 'account',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'sender',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'RoleRevoked',
    inputs: [
      {
        name: 'role',
        type: 'bytes32',
        indexed: true,
        internalType: 'bytes32',
      },
      {
        name: 'account',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'sender',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'SurplusSwept',
    inputs: [
      {
        name: 'treasury',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'amountScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'Swap',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'deltaScaled',
        type: 'int256',
        indexed: false,
        internalType: 'int256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'TargetAssetParamsChange',
    inputs: [
      {
        name: 'assetAddresses',
        type: 'address[]',
        indexed: false,
        internalType: 'address[]',
      },
      {
        name: 'targetAllocations',
        type: 'uint88[]',
        indexed: false,
        internalType: 'uint88[]',
      },
      {
        name: 'decimals',
        type: 'uint8[]',
        indexed: false,
        internalType: 'uint8[]',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'TreasurySet',
    inputs: [
      {
        name: 'treasury',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'error',
    name: 'AccessControlBadConfirmation',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AccessControlUnauthorizedAccount',
    inputs: [
      {
        name: 'account',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'neededRole',
        type: 'bytes32',
        internalType: 'bytes32',
      },
    ],
  },
  {
    type: 'error',
    name: 'AmountTooLarge',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AssetNotEligible',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BadAllocationSum',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BelowReserveFloor',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BurnExceedsCollateral',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BurnExceedsDrawn',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BurnFeeTooHigh',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DecimalMismatch',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DecimalsAboveMax',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DecimalsBelowMin',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DeltaTooLarge',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DepositExceedsTargetAllocation',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DrawLimitAboveMax',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DuplicateAsset',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ExceedsCollateralAllowance',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ExceedsDrawLimit',
    inputs: [],
  },
  {
    type: 'error',
    name: 'FixedPointOverflow',
    inputs: [],
  },
  {
    type: 'error',
    name: 'FloorAboveMax',
    inputs: [],
  },
  {
    type: 'error',
    name: 'FullAllocation',
    inputs: [],
  },
  {
    type: 'error',
    name: 'IndexNotAllowed',
    inputs: [],
  },
  {
    type: 'error',
    name: 'IndexTokenWiredElsewhere',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InsufficientCollateral',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InsufficientReserves',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InsufficientSurplus',
    inputs: [],
  },
  {
    type: 'error',
    name: 'LeverageAlreadyFixed',
    inputs: [],
  },
  {
    type: 'error',
    name: 'LeverageBelowOne',
    inputs: [],
  },
  {
    type: 'error',
    name: 'LeverageTooLarge',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MaxReservesLimit',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MaxReservesTooLarge',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MintFeeTooHigh',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MintTooSmall',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MintingDisabled',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NoReserves',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NotApprovedManager',
    inputs: [],
  },
  {
    type: 'error',
    name: 'OutsideCallStarved',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ReentrancyGuardReentrantCall',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ReturnExceedsDrawn',
    inputs: [],
  },
  {
    type: 'error',
    name: 'SafeERC20FailedOperation',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
    ],
  },
  {
    type: 'error',
    name: 'ShortDelivery',
    inputs: [],
  },
  {
    type: 'error',
    name: 'SwappingDisabled',
    inputs: [],
  },
  {
    type: 'error',
    name: 'TreasuryUnset',
    inputs: [],
  },
  {
    type: 'error',
    name: 'WithdrawalExceedsTargetAllocation',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroAddress',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroAllocation',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroAmount',
    inputs: [],
  },
] as const;
