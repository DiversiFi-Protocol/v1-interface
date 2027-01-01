import type { Address, Hex } from 'viem';

import type { TermsStanding } from '@/lib/terms/termsStanding';

/** What the terms window (`src/design/TermsWindow.tsx`) is open for, and how the account signs. */
export type TermsRequest = {
  account: Address;
  standing: Exclude<TermsStanding, 'accepted'>;
  signTerms: () => Promise<Hex>;
};

/*
 * Held outside the components, because the account can be refused by a flow whose form has left the page, and the one
 * window in the app's frame shows it all the same.
 */
let openRequest: TermsRequest | undefined;
const listeners = new Set<() => void>();

const publish = (request: TermsRequest | undefined) => {
  openRequest = request;
  listeners.forEach((listener) => listener());
};

export const subscribeToTermsRequest = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getTermsRequest = () => openRequest;

export const openTermsRequest = (request: TermsRequest) => publish(request);

/** Closes the window if it is still open for `account`. */
export const closeTermsRequest = (account: Address) => {
  if (openRequest?.account === account) publish(undefined);
};
