/**
 * DiversiFi's MintBurnRouter, the bounded entry to the reserve manager's `mint` and `burn` that every v2 mint and
 * redeem goes through: `mint(mintAmount, maxInputs, deadline)` and `burn(burnAmount, unsafe, minOutputs, deadline)`
 * refuse rather than take more or pay less of any listed coin, or land after the deadline. Copied whole from
 * v2-interface's `src/abi/mintBurnRouter.ts`; take a new copy from there rather than editing it here.
 */
export const mintBurnRouterAbi = [
  {
    type: 'constructor',
    inputs: [
      {
        name: 'reserveManagerAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'burn',
    inputs: [
      {
        name: 'burnAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'unsafe',
        type: 'bool',
        internalType: 'bool',
      },
      {
        name: 'minOutputs',
        type: 'tuple[]',
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
      {
        name: 'deadline',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'outputs',
        type: 'tuple[]',
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
    name: 'indexToken',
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
    name: 'mint',
    inputs: [
      {
        name: 'mintAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'maxInputs',
        type: 'tuple[]',
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
      {
        name: 'deadline',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'inputs',
        type: 'tuple[]',
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
    name: 'previewMint',
    inputs: [
      {
        name: 'mintAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'inputs',
        type: 'tuple[]',
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
    name: 'reserveManager',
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
    type: 'event',
    name: 'BurnRouted',
    inputs: [
      {
        name: 'caller',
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
        name: 'unsafe',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
      },
      {
        name: 'outputs',
        type: 'tuple[]',
        indexed: false,
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
      {
        name: 'minOutputs',
        type: 'tuple[]',
        indexed: false,
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
    anonymous: false,
  },
  {
    type: 'event',
    name: 'MintRouted',
    inputs: [
      {
        name: 'caller',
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
        name: 'inputs',
        type: 'tuple[]',
        indexed: false,
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
      {
        name: 'maxInputs',
        type: 'tuple[]',
        indexed: false,
        internalType: 'struct IMintBurnRouter.AssetAmount[]',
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
    anonymous: false,
  },
  {
    type: 'error',
    name: 'AmountTooLarge',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DeadlinePassed',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InputAboveMaximum',
    inputs: [],
  },
  {
    type: 'error',
    name: 'OutputBelowMinimum',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ReentrancyGuardReentrantCall',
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
    name: 'ZeroAddress',
    inputs: [],
  },
] as const;
