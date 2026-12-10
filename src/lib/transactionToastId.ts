/** How many transaction toast ids this page has handed out. */
let issuedTransactionToastIds = 0;

/**
 * An id for the one toast a mint, burn or swap keeps updating as its steps run. It only has to be unique within this
 * page, so a counter is enough. Not `crypto.randomUUID()`, which browsers define only in a secure context (https or
 * localhost): over plain http on another host, such as a Tailscale address, it is undefined and every press would fail
 * before the wallet was asked for anything. Ported from v2-interface's `newTransactionToastId`.
 */
export const newTransactionToastId = (action: 'mint' | 'burn' | 'swap') => {
  issuedTransactionToastIds += 1;
  return `${action}-${issuedTransactionToastIds}`;
};
