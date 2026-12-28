import type { ComponentType } from 'react';

import { TermsRoutes } from '@/constants/routes';

import DFiUSDMintUserTermsPage from '@/pages/Terms/DFiUSDMintUserTermsPage';
import DFiUSDTermsPage from '@/pages/Terms/DFiUSDTermsPage';
import GeneralTermsPage from '@/pages/Terms/GeneralTermsPage';
import USDPrimeTermsPage from '@/pages/Terms/USDPrimeTermsPage';

/**
 * The documents an account accepts when it signs the terms, in the order their text is fingerprinted
 * (`scripts/termsVersion.ts`). The app serves each at its path from this list, so a new product's terms join both at
 * once. The Privacy Notice tells people what is kept about them and is not part of what they sign.
 */
export const SIGNED_TERMS_DOCUMENTS: readonly { path: TermsRoutes; Page: ComponentType }[] = [
  { path: TermsRoutes.GeneralTerms, Page: GeneralTermsPage },
  { path: TermsRoutes.USDPrimeTerms, Page: USDPrimeTermsPage },
  { path: TermsRoutes.DFiUSDTerms, Page: DFiUSDTermsPage },
  { path: TermsRoutes.DFiUSDMintUserTerms, Page: DFiUSDMintUserTermsPage },
];
