/**
 * PortfolioManager, which invests for one savings fund. Copied whole from v2-interface's `src/abi/portfolioManager.ts`,
 * which syncs it from the contracts; take a new copy from there rather than editing it here.
 *
 * The app reads one thing with it: how much the fund's own manager lets it borrow (`drawCapScaled`).
 */
export const portfolioManagerAbi = [
  {
    type: 'constructor',
    inputs: [
      {
        name: 'reserveManagerAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'indexTokenAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'admin',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'initialChurnLimitBps',
        type: 'uint16',
        internalType: 'uint16',
      },
      {
        name: 'initialChurnWindowSeconds',
        type: 'uint32',
        internalType: 'uint32',
      },
      {
        name: 'abandonedReleaseDelaySeconds',
        type: 'uint32',
        internalType: 'uint32',
      },
      {
        name: 'provenGasLimitAddress',
        type: 'address',
        internalType: 'address',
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
    name: 'AUTO_COLLECT_HELPER_ROLE',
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
    name: 'CASH_KEEPER_ROLE',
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
    name: 'CURATOR_ROLE',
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
    name: 'GAIN_WINDOW_SECONDS',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint32',
        internalType: 'uint32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'MIN_AUCTION_DURATION',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint64',
        internalType: 'uint64',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'SENTINEL_ROLE',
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
    name: 'SWAP_CONNECTOR_ROLE',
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
    name: 'abandonedAt',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'timestamp',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'abandonedReleaseDelay',
    inputs: [],
    outputs: [
      {
        name: '',
        type: 'uint32',
        internalType: 'uint32',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'assetAllocation',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'maxAllocationQ96',
        type: 'uint96',
        internalType: 'uint96',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'auctionPriceQ96',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'priceQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'bleedMeter',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'meter',
        type: 'tuple',
        internalType: 'struct IPortfolioManager.BleedMeter',
        components: [
          {
            name: 'limitBps',
            type: 'uint16',
            internalType: 'uint16',
          },
          {
            name: 'maxScaled',
            type: 'uint96',
            internalType: 'uint96',
          },
          {
            name: 'budgetStoredScaled',
            type: 'uint96',
            internalType: 'uint96',
          },
          {
            name: 'budgetTimestamp',
            type: 'uint48',
            internalType: 'uint48',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'bookInvestmentsScaled',
    inputs: [],
    outputs: [
      {
        name: 'investmentsScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'bookValueScaled',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'valueScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'buy',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'assetAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'maxPaymentIn',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'receiver',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'data',
        type: 'bytes',
        internalType: 'bytes',
      },
    ],
    outputs: [
      {
        name: 'paymentPaid',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelAuction',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'churnBudgetScaled',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'budgetScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'churnMeter',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'meter',
        type: 'tuple',
        internalType: 'struct IPortfolioManager.ChurnMeter',
        components: [
          {
            name: 'limitBps',
            type: 'uint16',
            internalType: 'uint16',
          },
          {
            name: 'windowSeconds',
            type: 'uint32',
            internalType: 'uint32',
          },
          {
            name: 'budgetStoredScaled',
            type: 'uint96',
            internalType: 'uint96',
          },
          {
            name: 'budgetTimestamp',
            type: 'uint64',
            internalType: 'uint64',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'collectPending',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'receipts',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'collectPendingUnsafe',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'receipts',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'configureVault',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'shareTokenAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'feeReader',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'configureWrapper',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'subVault',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'depositSide',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'countedInvestmentsScaled',
    inputs: [],
    outputs: [
      {
        name: 'investmentsScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'everyMarkAtItsOwnReport',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'creditDeposit',
    inputs: [
      {
        name: 'assets',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'deployReserves',
    inputs: [
      {
        name: 'drawAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'depositUnderlying',
    inputs: [
      {
        name: 'vaults',
        type: 'address[]',
        internalType: 'address[]',
      },
      {
        name: 'depositAmounts',
        type: 'uint256[]',
        internalType: 'uint256[]',
      },
      {
        name: 'minSharesOut',
        type: 'uint256[]',
        internalType: 'uint256[]',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'drawCapScaled',
    inputs: [],
    outputs: [
      {
        name: 'capScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'exitGasOf',
    inputs: [
      {
        name: 'entry',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'provenGasLimit',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'committedExitGas',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'entryExitGas',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'ticketExitGas',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'countedTickets',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'feeReaderOf',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'feeReader',
        type: 'address',
        internalType: 'address',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'gainMeter',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'meter',
        type: 'tuple',
        internalType: 'struct IPortfolioManager.GainMeter',
        components: [
          {
            name: 'limitBps',
            type: 'uint16',
            internalType: 'uint16',
          },
          {
            name: 'budgetStoredScaled',
            type: 'uint96',
            internalType: 'uint96',
          },
          {
            name: 'budgetTimestamp',
            type: 'uint48',
            internalType: 'uint48',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'getAuction',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'remainingAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'startTime',
        type: 'uint64',
        internalType: 'uint64',
      },
      {
        name: 'duration',
        type: 'uint64',
        internalType: 'uint64',
      },
      {
        name: 'startPriceQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'minPriceQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'paymentAsset',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'paymentDecimals',
        type: 'uint8',
        internalType: 'uint8',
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
    name: 'getVaultWrappers',
    inputs: [
      {
        name: 'subVault',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'wrappers',
        type: 'address[]',
        internalType: 'address[]',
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
    name: 'isRegisteredUnderlying',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'registered',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'livePaymentAuctionCount',
    inputs: [
      {
        name: 'tokenAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'count',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'lockVault',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'operationInFlight',
    inputs: [],
    outputs: [
      {
        name: 'inFlight',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'position',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'record',
        type: 'tuple',
        internalType: 'struct IPortfolioManager.Position',
        components: [
          {
            name: 'shareToken',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'underlyingToken',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'wrapperSubVault',
            type: 'address',
            internalType: 'address',
          },
          {
            name: 'wrapperDepositSide',
            type: 'bool',
            internalType: 'bool',
          },
          {
            name: 'maxAllocationQ96',
            type: 'uint96',
            internalType: 'uint96',
          },
          {
            name: 'assetDecimals',
            type: 'uint8',
            internalType: 'uint8',
          },
          {
            name: 'costBasisScaled',
            type: 'uint256',
            internalType: 'uint256',
          },
          {
            name: 'locked',
            type: 'bool',
            internalType: 'bool',
          },
        ],
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'quotePaymentIn',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'assetAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'priceQ96',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'paymentAmount',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'recognizeGain',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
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
    name: 'recognizeGainWithinBudget',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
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
    name: 'redeemUnderlying',
    inputs: [
      {
        name: 'vaults',
        type: 'address[]',
        internalType: 'address[]',
      },
      {
        name: 'redeemAmounts',
        type: 'uint256[]',
        internalType: 'uint256[]',
      },
      {
        name: 'minAssetsOut',
        type: 'uint256[]',
        internalType: 'uint256[]',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'registerUnderlyingAsset',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'registeredUnderlyingDecimals',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'registered',
        type: 'bool',
        internalType: 'bool',
      },
      {
        name: 'assetDecimals',
        type: 'uint8',
        internalType: 'uint8',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'releaseAbandoned',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'recipient',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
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
    name: 'requestPendingRedeem',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'shares',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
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
    type: 'function',
    name: 'returnReserves',
    inputs: [
      {
        name: 'returnAmountScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'basketAssets',
        type: 'address[]',
        internalType: 'address[]',
      },
      {
        name: 'unstake',
        type: 'bool',
        internalType: 'bool',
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
    name: 'setAssetAllocation',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'maxAllocationQ96',
        type: 'uint96',
        internalType: 'uint96',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setBleedLimit',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'newLimitBps',
        type: 'uint16',
        internalType: 'uint16',
      },
      {
        name: 'newMaxScaled',
        type: 'uint96',
        internalType: 'uint96',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setChurnLimit',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'newLimitBps',
        type: 'uint16',
        internalType: 'uint16',
      },
      {
        name: 'newWindowSeconds',
        type: 'uint32',
        internalType: 'uint32',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setDrawCap',
    inputs: [
      {
        name: 'newDrawCapScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setGainLimit',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'newLimitBps',
        type: 'uint16',
        internalType: 'uint16',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'setVaultCostBasis',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'newCostBasisScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'settleExit',
    inputs: [
      {
        name: 'payer',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'receiver',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'sliceShares',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'supply',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    outputs: [
      {
        name: 'delivered',
        type: 'bool',
        internalType: 'bool',
      },
      {
        name: 'deliveredInFull',
        type: 'bool',
        internalType: 'bool',
      },
      {
        name: 'burnScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'repayScaled',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'releaseOut',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'indexDelivered',
        type: 'uint256',
        internalType: 'uint256',
      },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'startAuction',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'paymentAsset',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'amount',
        type: 'uint128',
        internalType: 'uint128',
      },
      {
        name: 'startPriceQ96',
        type: 'uint128',
        internalType: 'uint128',
      },
      {
        name: 'minPriceQ96',
        type: 'uint128',
        internalType: 'uint128',
      },
      {
        name: 'duration',
        type: 'uint64',
        internalType: 'uint64',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'stopAllocator',
    inputs: [
      {
        name: 'allocator',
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
    name: 'swap',
    inputs: [
      {
        name: 'tokenIn',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'tokenOut',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'amountIn',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'minAmountOut',
        type: 'uint256',
        internalType: 'uint256',
      },
      {
        name: 'connector',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'data',
        type: 'bytes',
        internalType: 'bytes',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'unconfigureVault',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'force',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'underlyingAssets',
    inputs: [],
    outputs: [
      {
        name: 'assets',
        type: 'address[]',
        internalType: 'address[]',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'underlyingVaults',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'vaults',
        type: 'address[]',
        internalType: 'address[]',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'unlockVault',
    inputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'unregisterUnderlyingAsset',
    inputs: [
      {
        name: 'assetAddress',
        type: 'address',
        internalType: 'address',
      },
      {
        name: 'force',
        type: 'bool',
        internalType: 'bool',
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'unstakeCollateral',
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
    name: 'vault',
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
    name: 'vaultOfShareToken',
    inputs: [
      {
        name: 'shareTokenAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    outputs: [
      {
        name: 'vaultAddress',
        type: 'address',
        internalType: 'address',
      },
    ],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'writeDown',
    inputs: [
      {
        name: 'token',
        type: 'address',
        internalType: 'address',
      },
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
    type: 'event',
    name: 'AbandonedTokenReleased',
    inputs: [
      {
        name: 'token',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'recipient',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'amount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'AssetAllocationSet',
    inputs: [
      {
        name: 'token',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'maxAllocationQ96',
        type: 'uint96',
        indexed: false,
        internalType: 'uint96',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'AuctionClosed',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'unsoldAmount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'AuctionFilled',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'buyer',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'assetAmount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'paymentPaid',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'priceQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'AuctionStarted',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'paymentAsset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'amount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'startPriceQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'minPriceQ96',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'startTime',
        type: 'uint64',
        indexed: false,
        internalType: 'uint64',
      },
      {
        name: 'duration',
        type: 'uint64',
        indexed: false,
        internalType: 'uint64',
      },
      {
        name: 'paymentDecimals',
        type: 'uint8',
        indexed: false,
        internalType: 'uint8',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'BleedBudgetSpent',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'lossScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'remainingBudgetScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'BleedLimitSet',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'limitBps',
        type: 'uint16',
        indexed: false,
        internalType: 'uint16',
      },
      {
        name: 'maxScaled',
        type: 'uint96',
        indexed: false,
        internalType: 'uint96',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'BookValueUpdated',
    inputs: [
      {
        name: 'token',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'valueScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'totalScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'ChurnBudgetSpent',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'chargeScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'remainingBudgetScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'ChurnLimitSet',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'limitBps',
        type: 'uint16',
        indexed: false,
        internalType: 'uint16',
      },
      {
        name: 'windowSeconds',
        type: 'uint32',
        indexed: false,
        internalType: 'uint32',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'DrawCapSet',
    inputs: [
      {
        name: 'drawCapScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'ExitGasCommitted',
    inputs: [
      {
        name: 'entry',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'entryExitGas',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'countedTickets',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'committedExitGas',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'FeeReaderSet',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'feeReader',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'GainBudgetSpent',
    inputs: [
      {
        name: 'allocator',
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
        name: 'remainingBudgetScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'GainLimitSet',
    inputs: [
      {
        name: 'allocator',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'limitBps',
        type: 'uint16',
        indexed: false,
        internalType: 'uint16',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'GainRecognized',
    inputs: [
      {
        name: 'token',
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
    name: 'LedgerWrittenDown',
    inputs: [
      {
        name: 'token',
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
    name: 'PendingCollected',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'subVault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'receipts',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'outputReceived',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'basisMovedScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'PendingForfeited',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'inputForfeited',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'outputForfeited',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'PendingRedeemRequested',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'subVault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'shares',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'receipts',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'basisMovedScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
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
    name: 'UnderlyingAssetAbandoned',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'UnderlyingAssetRegistered',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'UnderlyingAssetUnregistered',
    inputs: [
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'UnderlyingDeposit',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'sharesMinted',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'assetsDeposited',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'UnderlyingRedeem',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'sharesRedeemed',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'withdrawAmount',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'VaultAbandoned',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'VaultConfigured',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'asset',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'shareToken',
        type: 'address',
        indexed: false,
        internalType: 'address',
      },
      {
        name: 'maxAllocationQ96',
        type: 'uint96',
        indexed: false,
        internalType: 'uint96',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'VaultCostBasisOverridden',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'previousCostBasisScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
      {
        name: 'newCostBasisScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'VaultCostBasisUpdated',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'costBasisScaled',
        type: 'uint256',
        indexed: false,
        internalType: 'uint256',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'VaultLockSet',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'locked',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'VaultUnconfigured',
    inputs: [
      {
        name: 'vault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'WrapperConfigured',
    inputs: [
      {
        name: 'wrapper',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'subVault',
        type: 'address',
        indexed: true,
        internalType: 'address',
      },
      {
        name: 'depositSide',
        type: 'bool',
        indexed: false,
        internalType: 'bool',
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
    name: 'AllocationAboveMax',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AmountTooSmall',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ArrayMismatch',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AssetIsVaultShare',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AssetNotRegistered',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AuctionActive',
    inputs: [],
  },
  {
    type: 'error',
    name: 'AuctionExists',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BadAmount',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BadParams',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BadPriceBand',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BleedBudgetExceeded',
    inputs: [],
  },
  {
    type: 'error',
    name: 'BpsAboveMax',
    inputs: [],
  },
  {
    type: 'error',
    name: 'CannotRaiseCap',
    inputs: [],
  },
  {
    type: 'error',
    name: 'CannotRecognizeGainOnUnderlying',
    inputs: [],
  },
  {
    type: 'error',
    name: 'CannotRecognizeGainOnWrapper',
    inputs: [],
  },
  {
    type: 'error',
    name: 'CannotRegisterSavingsVault',
    inputs: [],
  },
  {
    type: 'error',
    name: 'CannotUnregisterIndexToken',
    inputs: [],
  },
  {
    type: 'error',
    name: 'CannotWriteDownIndexToken',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ChurnBudgetExceeded',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DecimalsAboveMax',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DrawCapExceeded',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DuplicateAsset',
    inputs: [],
  },
  {
    type: 'error',
    name: 'DurationTooShort',
    inputs: [],
  },
  {
    type: 'error',
    name: 'EmergencyActive',
    inputs: [],
  },
  {
    type: 'error',
    name: 'EmptyVault',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ExitGasBudgetExceeded',
    inputs: [],
  },
  {
    type: 'error',
    name: 'FixedPointOverflow',
    inputs: [],
  },
  {
    type: 'error',
    name: 'GainAboveMark',
    inputs: [],
  },
  {
    type: 'error',
    name: 'GainBudgetExceeded',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InexactDelivery',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InsufficientAsset',
    inputs: [],
  },
  {
    type: 'error',
    name: 'InvalidWrapper',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NoAuction',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NoProvenGasLimit',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NonzeroBalance',
    inputs: [],
  },
  {
    type: 'error',
    name: 'NotRedeemWrapper',
    inputs: [],
  },
  {
    type: 'error',
    name: 'OnlyVault',
    inputs: [],
  },
  {
    type: 'error',
    name: 'OutsideCallStarved',
    inputs: [],
  },
  {
    type: 'error',
    name: 'PaymentAssetNotAllowed',
    inputs: [],
  },
  {
    type: 'error',
    name: 'RateNotFavorable',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ReentrancyGuardReentrantCall',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ReleaseNotDue',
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
    name: 'SameAssetSwap',
    inputs: [],
  },
  {
    type: 'error',
    name: 'SelfPayment',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ShareDecimalsBelowMin',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ShareIsSavingsVault',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ShareTokenInUse',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ShareTokenMismatch',
    inputs: [],
  },
  {
    type: 'error',
    name: 'Slippage',
    inputs: [],
  },
  {
    type: 'error',
    name: 'SwapConnectorNotApproved',
    inputs: [],
  },
  {
    type: 'error',
    name: 'TokenCounted',
    inputs: [],
  },
  {
    type: 'error',
    name: 'TooManyTickets',
    inputs: [],
  },
  {
    type: 'error',
    name: 'VaultLocked',
    inputs: [],
  },
  {
    type: 'error',
    name: 'VaultNotApproved',
    inputs: [],
  },
  {
    type: 'error',
    name: 'VaultsAttached',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroFeeReader',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroShareToken',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroTotalInvestments',
    inputs: [],
  },
  {
    type: 'error',
    name: 'ZeroWindow',
    inputs: [],
  },
] as const;
