import type { Address } from 'viem';
import { hardhat, mainnet, sepolia } from 'viem/chains';

import { chainId } from './chain';

/**
 * The coins the account total counts beyond DiversiFi's own and DFiUSD's basket: the network's ether, and coins whose
 * price the chain itself gives. A coin is listed only where Chainlink publishes a live price for it on Ethereum, or
 * where its own contract says what it redeems for in a coin that is priced; not every such coin is listed.
 * docs/reference/shell.md owns the rules and how an entry is checked before it is added.
 *
 * Plain version: the list of coins the app knows how to price, with where on the blockchain each price is read.
 */

/**
 * One number a coin's price is multiplied from. A `feed` is a Chainlink price feed: what one coin costs in dollars, or
 * in ether, bitcoin or whatever the next factor prices, as an integer with `decimals` decimals, published again at
 * least every `heartbeatHours`. A `redemption` is how much of the coin under it one whole coin pays out, by the coin's
 * own contract; both coins have 18 decimals.
 */
export type PriceFactor =
  | { kind: 'feed'; address: Address; decimals: number; heartbeatHours: number }
  | { kind: 'redemption'; address: Address; functionName: RedemptionRead };

/** `convertToAssets` of an ERC-4626 savings coin, asked for one whole coin, or wstETH's own read. */
type RedemptionRead = 'convertToAssets' | 'stEthPerToken';

export type WalletCoin = {
  symbol: string;
  /** Null for ether, which has no contract. */
  address: Address | null;
  decimals: number;
  /** Its color in the Account page's list and bar. */
  color: string;
  /**
   * One coin's price in dollars is the product of these. A redemption with nothing after it pays out a coin of
   * DFiUSD's basket, which the account total counts at a dollar.
   */
  price: readonly PriceFactor[];
};

const feed = (address: Address, decimals: number, heartbeatHours: number): PriceFactor => ({
  kind: 'feed',
  address,
  decimals,
  heartbeatHours,
});
const redemption = (address: Address, functionName: RedemptionRead): PriceFactor => ({
  kind: 'redemption',
  address,
  functionName,
});

const ETH_IN_DOLLARS = feed('0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419', 8, 1);
const BTC_IN_DOLLARS = feed('0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c', 8, 1);
const STETH_IN_DOLLARS = feed('0xCfE54B5cD566aB89272946F602D76Ea879CAb4a8', 8, 1);
const CRVUSD_IN_DOLLARS = feed('0xEEf0C605546958c1f899b6fB336C20671f9cD49F', 8, 24);
const WSTETH_IN_STETH = redemption('0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0', 'stEthPerToken');
const SOLVBTC_IN_BTC = feed('0x936B31C428C29713343E05D631e69304f5cF5f49', 8, 24);
const USDF_IN_DOLLARS = feed('0xb177857a1799aA5F7fEb5799Fdf12CbE8fdF78B1', 8, 24);
const USDD_IN_DOLLARS = feed('0xBfC7d98Eea35380ceEC0a1DC1702Ea186723602C', 18, 24);
const GOLD_OUNCE_IN_DOLLARS = feed('0x214eD9Da11D2fbe465a6fc601a91E62EbEc1a0D6', 8, 24);
const DOLA_IN_DOLLARS = feed('0xE33592594f72Cc7ec8a05788be8E8455746C3a32', 8, 24);

const MAINNET_WALLET_COINS: WalletCoin[] = [
  // Ether and coins that stand for it.
  { symbol: 'ETH', address: null, decimals: 18, color: '#8c9eea', price: [ETH_IN_DOLLARS] },
  {
    symbol: 'WETH',
    address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    decimals: 18,
    color: '#a3b1f2',
    price: [ETH_IN_DOLLARS],
  },
  {
    symbol: 'stETH',
    address: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84',
    decimals: 18,
    color: '#5cc4ff',
    price: [STETH_IN_DOLLARS],
  },
  {
    symbol: 'wstETH',
    address: '0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0',
    decimals: 18,
    color: '#3f9fe8',
    price: [WSTETH_IN_STETH, STETH_IN_DOLLARS],
  },
  {
    symbol: 'rETH',
    address: '0xae78736Cd615f374D3085123A210448E74Fc6393',
    decimals: 18,
    color: '#ff9a73',
    price: [feed('0x536218f9E9Eb48863970252233c8F271f554C2d0', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'cbETH',
    address: '0xBe9895146f7AF43049ca1c1AE358B0541Ea49704',
    decimals: 18,
    color: '#5b8cff',
    price: [feed('0xF017fcB346A1885194689bA23Eff2fE6fA5C483b', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'weETH',
    address: '0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee',
    decimals: 18,
    color: '#b79bff',
    price: [feed('0x5c9C449BbC9a6075A2c061dF312a35fd1E05fF22', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'ezETH',
    address: '0xbf5495Efe5DB9ce00f80364C8B423567e58d2110',
    decimals: 18,
    color: '#b8ef5a',
    price: [feed('0x636A000262F6aA9e1F094ABF0aD8f645C44f641C', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'mETH',
    address: '0xd5F7838F5C461fefF7FE49ea5ebaF7728bB0ADfa',
    decimals: 18,
    color: '#79d9c9',
    price: [feed('0x5b563107C8666d2142C216114228443B94152362', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'ETHx',
    address: '0xA35b1B31Ce002FBF2058D22F30f95D405200A15b',
    decimals: 18,
    color: '#4fd18b',
    price: [feed('0xC5f8c4aB091Be1A899214c0C3636ca33DcA0C547', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'OETH',
    address: '0x856c4Efb76C1D1AE02e20CEB03A2A6a08b0b8dC3',
    decimals: 18,
    color: '#4f9dff',
    price: [feed('0x703118C4CbccCBF2AB31913e0f8075fbbb15f563', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'rsETH',
    address: '0xA1290d69c65A6Fe4DF752f95823fae25cB99e5A7',
    decimals: 18,
    color: '#c9e66b',
    price: [feed('0x9d2F2f96B24C444ee32E57c04F7d944bcb8c8549', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'LsETH',
    address: '0x8c1BEd5b9a0928467c9B1341Da1D7BD5e10b6549',
    decimals: 18,
    color: '#7fb2c9',
    price: [feed('0xE858728eB31a25C4AcCcE17d01B68dCFC3A0ED2C', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'tETH',
    address: '0xD11c452fc99cF405034ee446803b6F6c1F6d5ED8',
    decimals: 18,
    color: '#9fd18a',
    price: [
      feed('0x7B2Fb2c667af80Bccc0B2556378352dFDE2be914', 18, 24),
      WSTETH_IN_STETH,
      STETH_IN_DOLLARS,
    ],
  },
  {
    symbol: 'ETH+',
    address: '0xE72B141DF173b999AE7c1aDcbF60Cc9833Ce56a8',
    decimals: 18,
    color: '#d3a4f5',
    price: [feed('0x66Ab900341C98de949EC31d11b3C4180743844F1', 18, 24)],
  },
  // Bitcoin on Ethereum.
  {
    symbol: 'WBTC',
    address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    decimals: 8,
    color: '#f5a04a',
    price: [feed('0xfdFD9C85aD200c506Cf9e21F1FD8dd01932FBB23', 8, 24), BTC_IN_DOLLARS],
  },
  {
    symbol: 'cbBTC',
    address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',
    decimals: 8,
    color: '#6d9bff',
    price: [feed('0x2665701293fCbEB223D11A08D826563EDcCE423A', 8, 24)],
  },
  {
    symbol: 'tBTC',
    address: '0x18084fbA666a33d37592fA2633fD49a74DD93a88',
    decimals: 18,
    color: '#d8d2c4',
    price: [feed('0x8350b7De6a6a2C1368E7D4Bd968190e13E354297', 8, 24)],
  },
  {
    symbol: 'LBTC',
    address: '0x8236a87084f8B84306f72007F36F2618A5634494',
    decimals: 8,
    color: '#6fd6d0',
    price: [feed('0x5c29868C58b6e15e2b962943278969Ab6a7D3212', 8, 24), BTC_IN_DOLLARS],
  },
  {
    symbol: 'SolvBTC',
    address: '0x7A56E1C57C7475CCf742a1832B028F0456652F97',
    decimals: 18,
    color: '#ffb56b',
    price: [SOLVBTC_IN_BTC, BTC_IN_DOLLARS],
  },
  {
    symbol: 'xSolvBTC',
    address: '0xd9D920AA40f578ab794426F5C90F6C731D159DEf',
    decimals: 18,
    color: '#e8a16f',
    price: [
      feed('0x1f34794A16D644b9810477EbF3f0b3870141E2e3', 18, 24),
      SOLVBTC_IN_BTC,
      BTC_IN_DOLLARS,
    ],
  },
  {
    symbol: 'FBTC',
    address: '0xC96dE26018A54D51c097160568752c4E3BD6C364',
    decimals: 8,
    color: '#94a0b8',
    price: [feed('0xe5346a4Fd329768A99455d969724768a00CA63FB', 18, 24), BTC_IN_DOLLARS],
  },
  {
    symbol: 'hemiBTC',
    address: '0x06ea695B91700071B161A434fED42D1DcbAD9f00',
    decimals: 8,
    color: '#ff8a5c',
    price: [feed('0x7Ff41654D1551F01E622e2b1050EA027a3A6C9dc', 18, 24), BTC_IN_DOLLARS],
  },
  // Stablecoins DFiUSD does not hold, and savings coins that redeem for a stablecoin.
  {
    symbol: 'USDe',
    address: '0x4c9EDD5852cd905f086C759E8383e09bff1E68B3',
    decimals: 18,
    color: '#c9ccd1',
    price: [feed('0xa569d910839Ae8865Da8F8e70FfFb0cBA869F961', 8, 23)],
  },
  {
    symbol: 'sUSDe',
    address: '0x9D39A5DE30e57443BfF2A8307A4256c8797A3497',
    decimals: 18,
    color: '#a9adb5',
    price: [feed('0xFF3BC18cCBd5999CE63E788A1c250a88626aD099', 8, 24)],
  },
  {
    symbol: 'PYUSD',
    address: '0x6c3ea9036406852006290770BEdFcAbA0e23A0e8',
    decimals: 6,
    color: '#5a9cf0',
    price: [feed('0x8f1dF6D7F2db73eECE86a18b4381F4707b918FB1', 8, 24)],
  },
  {
    symbol: 'RLUSD',
    address: '0x8292Bb45bf1Ee4d140127049757C2E0fF06317eD',
    decimals: 18,
    color: '#8fa8ff',
    price: [feed('0x26C46B7aD0012cA71F2298ada567dC9Af14E7f2A', 8, 24)],
  },
  {
    symbol: 'USDG',
    address: '0xe343167631d89B6Ffc58B88d6b7fB0228795491D',
    decimals: 6,
    color: '#8bd672',
    price: [feed('0x14f0737d6b705259e521EA6E9E3506AC78dBd311', 8, 24)],
  },
  {
    symbol: 'USD1',
    address: '0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d',
    decimals: 18,
    color: '#e3c27a',
    price: [feed('0xF0d9bb015Cd7BfAb877B7156146dc09Bf461370d', 8, 24)],
  },
  {
    symbol: 'USDtb',
    address: '0xC139190F447e929f090Edeb554D95AbB8b18aC1C',
    decimals: 18,
    color: '#b4b0e8',
    price: [feed('0x66704DAD467A7cA508B3be15865D9B9F3E186c90', 8, 24)],
  },
  {
    symbol: 'USD0',
    address: '0x73A15FeD60Bf67631dC6cd7Bc5B6e8da8190aCF5',
    decimals: 18,
    color: '#62d5a0',
    price: [feed('0x7e891DEbD8FA0A4Cf6BE58Ddff5a8ca174FebDCB', 8, 24)],
  },
  {
    symbol: 'USDf',
    address: '0xFa2B947eEc368f42195f24F36d2aF29f7c24CeC2',
    decimals: 18,
    color: '#7ec8d9',
    price: [USDF_IN_DOLLARS],
  },
  {
    symbol: 'sUSDf',
    address: '0xc8CF6D7991f15525488b2A83Df53468D682Ba4B0',
    decimals: 18,
    color: '#a5dbe6',
    price: [
      redemption('0xc8CF6D7991f15525488b2A83Df53468D682Ba4B0', 'convertToAssets'),
      USDF_IN_DOLLARS,
    ],
  },
  {
    symbol: 'apxUSD',
    address: '0x98A878b1Cd98131B271883B390f68D2c90674665',
    decimals: 18,
    color: '#d9a3b0',
    price: [feed('0x651b101f72F82630cf59c68E6EE4305aFBd3B1F5', 18, 24)],
  },
  {
    symbol: 'USDD',
    address: '0x4f8e5DE400DE08B164E7421B3EE387f461beCD1A',
    decimals: 18,
    color: '#4fc3b5',
    price: [USDD_IN_DOLLARS],
  },
  {
    symbol: 'sUSDD',
    address: '0xC5d6A7B61d18AfA11435a889557b068BB9f29930',
    decimals: 18,
    color: '#86d9c0',
    price: [
      redemption('0xC5d6A7B61d18AfA11435a889557b068BB9f29930', 'convertToAssets'),
      USDD_IN_DOLLARS,
    ],
  },
  {
    symbol: 'AUSD',
    address: '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a',
    decimals: 6,
    color: '#e6a35c',
    price: [feed('0xB00341502DfEA6Ced8A5786b4059d29dA5E4D1FD', 18, 24)],
  },
  {
    symbol: 'mUSD',
    address: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
    decimals: 6,
    color: '#ff8f4d',
    price: [feed('0xc90E3460424fb8ea79775089E9053113FEE34Ed0', 8, 24)],
  },
  {
    symbol: 'U',
    address: '0xcE24439F2D9C6a2289F741120FE202248B666666',
    decimals: 18,
    color: '#c4e35f',
    price: [feed('0xF6351B2dCF0110E76c71C1d319Af2f410454B6f3', 18, 24)],
  },
  {
    symbol: 'OUSD',
    address: '0x9f6F3991D525015a6F8CaF062C83b62fD3AC4436',
    decimals: 6,
    color: '#92b4d8',
    price: [feed('0xaf0311CCc42d22D2624fEC8024119cb71bBc7418', 8, 24)],
  },
  {
    symbol: 'TUSD',
    address: '0x0000000000085d4780B73119b644AE5ecd22b376',
    decimals: 18,
    color: '#5f9ee0',
    price: [feed('0xec746eCF986E2927Abd291a2A1716c940100f8Ba', 8, 24)],
  },
  {
    symbol: 'USDP',
    address: '0x8E870D67F660D95d5be530380D0eC0bd388289E1',
    decimals: 18,
    color: '#6fc98a',
    price: [feed('0x09023c0DA49Aaf8fc3fA3ADF34C6A7016D38D5e3', 8, 24)],
  },
  {
    symbol: 'FRAX',
    address: '0x853d955aCEf822Db058eb8505911ED77F175b99e',
    decimals: 18,
    color: '#b9bcc4',
    price: [feed('0xB9E1E3A9feFf48998E45Fa90847ed4D467E8BcfD', 8, 1)],
  },
  {
    symbol: 'LUSD',
    address: '0x5f98805A4E8be255a32880FDeC7F6728C6568bA0',
    decimals: 18,
    color: '#6db5ff',
    price: [feed('0x3D7aE7E594f2f2091Ad8798313450130d0Aba3a0', 8, 24)],
  },
  {
    symbol: 'crvUSD',
    address: '0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E',
    decimals: 18,
    color: '#e97f6e',
    price: [CRVUSD_IN_DOLLARS],
  },
  {
    symbol: 'scrvUSD',
    address: '0x0655977FEb2f289A4aB78af67BAB0d17aAb84367',
    decimals: 18,
    color: '#f0a090',
    price: [
      redemption('0x0655977FEb2f289A4aB78af67BAB0d17aAb84367', 'convertToAssets'),
      CRVUSD_IN_DOLLARS,
    ],
  },
  {
    symbol: 'DOLA',
    address: '0x865377367054516e17014CcdED1e7d814EDC9ce4',
    decimals: 18,
    color: '#8c9bff',
    price: [DOLA_IN_DOLLARS],
  },
  {
    symbol: 'sDOLA',
    address: '0xb45ad160634c528Cc3D2926d9807104FA3157305',
    decimals: 18,
    color: '#b0baff',
    price: [
      redemption('0xb45ad160634c528Cc3D2926d9807104FA3157305', 'convertToAssets'),
      DOLA_IN_DOLLARS,
    ],
  },
  {
    symbol: 'sUSDai',
    address: '0x0B2b2B2076d95dda7817e785989fE353fe955ef9',
    decimals: 18,
    color: '#d6b1a2',
    price: [feed('0xF7E906179255EF13270604197610B79bFfe546ca', 8, 24)],
  },
  {
    symbol: 'EURC',
    address: '0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c',
    decimals: 6,
    color: '#6a9ff5',
    price: [feed('0x04F84020Fdf10d9ee64D1dcC2986EDF2F556DA11', 8, 24)],
  },
  {
    symbol: 'sDAI',
    address: '0x83F20F44975D03b1b09e64809B757c47f942BEeA',
    decimals: 18,
    color: '#d9b85c',
    price: [redemption('0x83F20F44975D03b1b09e64809B757c47f942BEeA', 'convertToAssets')],
  },
  {
    symbol: 'sUSDS',
    address: '0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD',
    decimals: 18,
    color: '#f0b49e',
    price: [redemption('0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD', 'convertToAssets')],
  },
  {
    symbol: 'stUSDS',
    address: '0x99CD4Ec3f88A45940936F469E4bB72A2A701EEB9',
    decimals: 18,
    color: '#d68a70',
    price: [redemption('0x99CD4Ec3f88A45940936F469E4bB72A2A701EEB9', 'convertToAssets')],
  },
  {
    symbol: 'sfrxUSD',
    address: '0xcf62F905562626CfcDD2261162a51fd02Fc9c5b6',
    decimals: 18,
    color: '#f0b8cd',
    price: [redemption('0xcf62F905562626CfcDD2261162a51fd02Fc9c5b6', 'convertToAssets')],
  },
  // Gold.
  {
    symbol: 'PAXG',
    address: '0x45804880De22913dAFE09f4980848ECE6EcbAf78',
    decimals: 18,
    color: '#e0bd4f',
    price: [feed('0x9944D86CEB9160aF5C5feB251FD671923323f8C3', 8, 24)],
  },
  {
    symbol: 'PAXGy',
    address: '0x6c6494Fd9962eB98B94ffA48F6679058F820700e',
    decimals: 18,
    color: '#f2d987',
    price: [feed('0xaaA69F0bC7E355581a83002B597Fe5c6C134ae08', 18, 24), GOLD_OUNCE_IN_DOLLARS],
  },
  // Tokens of apps on Ethereum.
  {
    symbol: 'LINK',
    address: '0x514910771AF9Ca656af840dff83E8264EcF986CA',
    decimals: 18,
    color: '#6d92ff',
    price: [feed('0x2c1d072e956AFFC0D435Cb7AC38EF18d24d9127c', 8, 1)],
  },
  {
    symbol: 'UNI',
    address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
    decimals: 18,
    color: '#ff6fb1',
    price: [feed('0x553303d460EE0afB37EdFf9bE42922D8FF63220e', 8, 1)],
  },
  {
    symbol: 'AAVE',
    address: '0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9',
    decimals: 18,
    color: '#b58cf0',
    price: [feed('0x547a514d5e3769680Ce22B2361c10Ea13619e8a9', 8, 1)],
  },
  {
    symbol: 'LDO',
    address: '0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32',
    decimals: 18,
    color: '#ff9f8f',
    price: [feed('0x4e844125952D32AcdF339BE976c98E22F6F318dB', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'ENS',
    address: '0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72',
    decimals: 18,
    color: '#7a9dff',
    price: [feed('0x5C00128d4d1c2F4f652C267d7bcdD7aC99C16E16', 8, 24)],
  },
  {
    symbol: 'MKR',
    address: '0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2',
    decimals: 18,
    color: '#3fc7a8',
    price: [feed('0xec1D1B3b0443256cc3860e24a46F108e699484Aa', 8, 1)],
  },
  {
    symbol: 'SKY',
    address: '0x56072C95FAA701256059aa122697B133aDEd9279',
    decimals: 18,
    color: '#a68bff',
    price: [feed('0xee10fE5E7aa92dd7b136597449c3d5813cFC5F18', 8, 24)],
  },
  {
    symbol: 'CRV',
    address: '0xD533a949740bb3306d119CC777fa900bA034cd52',
    decimals: 18,
    color: '#f0d060',
    price: [feed('0xCd627aA160A6fA45Eb793D19Ef54f5062F20f33f', 8, 24)],
  },
  {
    symbol: 'CVX',
    address: '0x4e3FBD56CD56c3e72c1403e103b45Db9da5B9D2B',
    decimals: 18,
    color: '#ff9555',
    price: [feed('0xd962fC30A72A84cE50161031391756Bf2876Af5D', 8, 24)],
  },
  {
    symbol: 'COMP',
    address: '0xc00e94Cb662C3520282E6f5717214004A7f26888',
    decimals: 18,
    color: '#2fd694',
    price: [feed('0xdbd020CAeF83eFd542f4De03e3cF0C28A4428bd5', 8, 1)],
  },
  {
    symbol: 'SNX',
    address: '0xC011a73ee8576Fb46F5E1c5751cA3B9Fe0af2a6F',
    decimals: 18,
    color: '#38c8f5',
    price: [feed('0xDC3EA94CD0AC27d9A86C180091e7f78C683d3699', 8, 24)],
  },
  {
    symbol: 'YFI',
    address: '0x0bc529c00C6401aEF6D220BE8C6Ea1667F6Ad93e',
    decimals: 18,
    color: '#4d9bf5',
    price: [feed('0xA027702dbb89fbd58938e4324ac03B58d812b0E1', 8, 24)],
  },
  {
    symbol: '1INCH',
    address: '0x111111111117dC0aa78b770fA6A738034120C302',
    decimals: 18,
    color: '#9fb3c8',
    price: [feed('0xc929ad75B72593967DE83E7F7Cda0493458261D9', 8, 24)],
  },
  {
    symbol: 'SUSHI',
    address: '0x6B3595068778DD592e39A122f4f5a5cF09C90fE2',
    decimals: 18,
    color: '#f57fb8',
    price: [feed('0xCc70F09A6CC17553b2E31954cD36E4A2d89501f7', 8, 24)],
  },
  {
    symbol: 'xSUSHI',
    address: '0x8798249c2E607446EfB7Ad49eC89dD1865Ff4272',
    decimals: 18,
    color: '#e58fd0',
    price: [feed('0xF05D9B6C08757EAcb1fbec18e36A1B7566a13DEB', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'BAL',
    address: '0xba100000625a3754423978a60c9317c58a424e3D',
    decimals: 18,
    color: '#c7c9ce',
    price: [feed('0xdF2917806E30300537aEB49A7663062F4d1F2b5F', 8, 24)],
  },
  {
    symbol: 'RPL',
    address: '0xD33526068D116cE69F19A9ee46F0bd304F21A51f',
    decimals: 18,
    color: '#ffa06b',
    price: [feed('0x4E155eD98aFE9034b7A5962f6C84c86d869daA9d', 8, 24)],
  },
  {
    symbol: 'FXS',
    address: '0x3432B6A60D23Ca0dFCa7761B7ab56459D9C964D0',
    decimals: 18,
    color: '#a5a8b0',
    price: [feed('0x6Ebc52C8C1089be9eB3945C4350B68B8E4C2233f', 8, 24)],
  },
  {
    symbol: 'RSR',
    address: '0x320623b8E4fF03373931769A31Fc52A4E78B5d70',
    decimals: 18,
    color: '#d3cdb9',
    price: [feed('0x759bBC1be8F90eE6457C44abc7d443842a976d02', 8, 24)],
  },
  {
    symbol: 'OHM',
    address: '0x64aa3364F17a4D01c6f1751Fd97C2BD3D7e7f1D5',
    decimals: 9,
    color: '#8fa79a',
    price: [feed('0x9a72298ae3886221820B1c878d12D872087D3a23', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'MLN',
    address: '0xec67005c4E498Ec7f55E092bd1d35cbC47C91892',
    decimals: 18,
    color: '#c9b6ff',
    price: [feed('0xDaeA8386611A157B08829ED4997A8A62B557014C', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'KNC',
    address: '0xdeFA4e8a7bcBA345F687a2f1456F5Edd9CE97202',
    decimals: 18,
    color: '#3fcf9f',
    price: [feed('0xf8fF43E991A81e6eC886a3D281A2C6cC19aE70Fc', 8, 24)],
  },
  {
    symbol: 'ZRX',
    address: '0xE41d2489571d322189246DaFA5ebDe1F4699F498',
    decimals: 18,
    color: '#b8c0c8',
    price: [feed('0x2885d15b8Af22648b98B122b22FDF4D2a56c6023', 8, 24)],
  },
  {
    symbol: 'REN',
    address: '0x408e41876cCCDC0F92210600ef50372656052a38',
    decimals: 18,
    color: '#8f9bb0',
    price: [feed('0x3147D7203354Dc06D9fd350c7a2437bcA92387a4', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'RDNT',
    address: '0x137dDB47Ee24EaA998a535Ab00378d6BFa84F893',
    decimals: 18,
    color: '#4fe0d0',
    price: [feed('0x393CC05baD439c9B36489384F11487d9C8410471', 8, 24)],
  },
  {
    symbol: 'SPELL',
    address: '0x090185f2135308BaD17527004364eBcC2D37e5F6',
    decimals: 18,
    color: '#8a8cf5',
    price: [feed('0x8c110B94C5f1d347fAcF5E1E938AB2db60E3c9a8', 8, 24)],
  },
  {
    symbol: 'SWELL',
    address: '0x0a6E7Ba5042B38349e437ec6Db6214AEC7B35676',
    decimals: 18,
    color: '#6f8bff',
    price: [feed('0x2a638b1203a3B62FF003598B7165Fc5cd5b13B00', 18, 24), ETH_IN_DOLLARS],
  },
  // Other networks, games and communities.
  {
    symbol: 'BNB',
    address: '0xB8c77482e45F1F44dE1745F52C74426C631bDD52',
    decimals: 18,
    color: '#edc04a',
    price: [feed('0x14e613AC84a31f709eadbdF89C6CC390fDc9540A', 8, 24)],
  },
  {
    symbol: 'ARB',
    address: '0xB50721BCf8d664c30412Cfbc6cf7a15145234ad1',
    decimals: 18,
    color: '#4fb0f0',
    price: [feed('0x31697852a68433DbCc2Ff612c516d69E3D9bd08F', 8, 24)],
  },
  // Chainlink's feed for POL keeps the coin's old name, MATIC / USD.
  {
    symbol: 'POL',
    address: '0x455e53CBB86018Ac2B8092FdCd39d8444aFFC3F6',
    decimals: 18,
    color: '#a77bf3',
    price: [feed('0x7bAC85A8a13A4BcD8abb3eB7d6b4d632c5a57676', 8, 24)],
  },
  {
    symbol: 'IMX',
    address: '0xF57e7e7C23978C3cAEC3C3548E3D615c346e79fF',
    decimals: 18,
    color: '#8fe0e8',
    price: [feed('0xBAEbEFc1D023c0feCcc047Bff42E75F15Ff213E6', 8, 24)],
  },
  {
    symbol: 'GRT',
    address: '0xc944E90C64B2c07662A292be6244BDf05Cda44a7',
    decimals: 18,
    color: '#9a83ff',
    price: [feed('0x86cF33a451dE9dc61a2862FD94FF4ad4Bd65A5d2', 8, 24)],
  },
  {
    symbol: 'SHIB',
    address: '0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE',
    decimals: 18,
    color: '#ffab3d',
    price: [feed('0x8dD1CD88F43aF196ae478e91b9F5E4Ac69A97C61', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'APE',
    address: '0x4d224452801ACEd8B2F0aebE155379bb5D594381',
    decimals: 18,
    color: '#6c93ff',
    price: [feed('0xD10aBbC76679a20055E167BB80A24ac851b37056', 8, 24)],
  },
  {
    symbol: 'SAND',
    address: '0x3845badAde8e6dFF049820680d1F14bD3903a5d0',
    decimals: 18,
    color: '#3fbcf5',
    price: [feed('0x35E3f7E558C04cE7eEE1629258EcbbA03B36Ec56', 8, 24)],
  },
  {
    symbol: 'MANA',
    address: '0x0F5D2fB29fb7d3CFeE444a200298f468908cC942',
    decimals: 18,
    color: '#ff7d86',
    price: [feed('0x82A44D92D6c329826dc557c5E1Be6ebeC5D5FeB9', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'ENJ',
    address: '0xF629cBd94d3791C9250152BD8dfBDF380E2a3B9c',
    decimals: 18,
    color: '#8d7bea',
    price: [feed('0x24D9aB51950F3d62E9144fdC2f3135DAA6Ce8D1B', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'BAT',
    address: '0x0D8775F648430679A709E98d2b0Cb6250d2887EF',
    decimals: 18,
    color: '#ff7f57',
    price: [feed('0x0d16d4528239e9ee52fa531af613AcdB23D88c94', 18, 24), ETH_IN_DOLLARS],
  },
  {
    symbol: 'WLFI',
    address: '0xdA5e1988097297dCdc1f90D4dFE7909e847CBeF6',
    decimals: 18,
    color: '#e6cd8a',
    price: [feed('0x14E5FC91Ddb3f97C33013Cc9fA74F54062Ad1Aa1', 8, 24)],
  },
  {
    symbol: 'SXT',
    address: '0xE6Bfd33F52d82Ccb5b37E16D3dD81f9FFDAbB195',
    decimals: 18,
    color: '#c07bf0',
    price: [feed('0x2D27d9e1b74936D8E83c4BA118F09A4c4a897f62', 8, 24)],
  },
  {
    symbol: 'XCN',
    address: '0xA2cd3D43c775978A96BdBf12d733D5A1ED94fb18',
    decimals: 18,
    color: '#a9b8c9',
    price: [feed('0xeb988B77b94C186053282BfcD8B7ED55142D3cAB', 8, 24)],
  },
];

const WALLET_COINS_BY_CHAIN: Record<number, WalletCoin[]> = {
  [mainnet.id]: MAINNET_WALLET_COINS,
  // Test networks: ether and coins there are worth nothing.
  [sepolia.id]: [],
  [hardhat.id]: [],
};

export const WALLET_COINS = WALLET_COINS_BY_CHAIN[chainId];
