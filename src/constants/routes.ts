export enum PageRoutes {
  Home = '/',
  DFiUSD = '/dfiusd',
  Account = '/account',
  Vaults = '/vaults',
  VaultPage = '/vaults/:vaultAddress',
  Blocked = '/blocked',
  NotFound = '*',

  Terms = '/terms',
  MintAgreement = '/mint-agreement',
  DfiUsdTerms = '/dfiusd-terms',
}

export enum TermsRoutes {
  GeneralTerms = '/terms/GeneralTerms',
  USDPrimeTerms = '/terms/USDPrimeTerms',
  PrivacyNotice = '/terms/PrivacyNotice',
  DFiUSDTerms = '/terms/DFiUSDTerms',
  DFiUSDMintUserTerms = '/terms/DFiUSDMintUserTerms',
}

/** One listed vault's page. */
export const vaultPagePath = (vaultAddress: string) => `${PageRoutes.Vaults}/${vaultAddress}`;
