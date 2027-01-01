import { EXPLORER_URL } from '@/constants/chain';

/** A toast's link to the transaction on the explorer, or none on a network without one. */
export const viewTransaction = (txHash: string) =>
  EXPLORER_URL == null
    ? undefined
    : {
        label: 'View tx',
        onClick: () => {
          window.open(`${EXPLORER_URL}/tx/${txHash}`, '_blank');
        },
      };
