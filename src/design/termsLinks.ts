import { TermsRoutes } from '@/constants/routes';

/** The terms documents, in the order the footer and the `/terms` page list them. */
export const TERMS_LINKS = [
  { label: 'General Terms', href: TermsRoutes.GeneralTerms },
  { label: 'USD Prime Terms', href: TermsRoutes.USDPrimeTerms },
  { label: 'DFiUSD Terms', href: TermsRoutes.DFiUSDTerms },
  { label: 'Mint User Agreement', href: TermsRoutes.DFiUSDMintUserTerms },
  { label: 'Privacy Notice', href: TermsRoutes.PrivacyNotice },
];
