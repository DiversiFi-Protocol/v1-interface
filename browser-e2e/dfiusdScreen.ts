import type { Page } from '@playwright/test';

/* The parts of the swap, mint and redeem screen that the specs of its requests read and press. */

export const swapScreenOf = (page: Page) =>
  page.getByRole('region', { name: 'swap, mint and redeem' });
export const walletRequests = (page: Page) => page.getByTestId('dfiusd-wallet-requests');
export const tryAgain = (page: Page) =>
  swapScreenOf(page).getByRole('button', { name: 'try again' });
/** What the review says of a request that stopped, and the same place as a selector, for `watchNotes`. */
export const whatHappened = (page: Page) => swapScreenOf(page).getByRole('alert');
export const WHAT_HAPPENED = '[aria-label="swap, mint and redeem"] [role="alert"]';
