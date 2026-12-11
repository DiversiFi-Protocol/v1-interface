import { useState } from 'react';

import { Check, Copy } from 'lucide-react';
import type { Address } from 'viem';

import { EXPLORER_URL } from '@/constants/chain';

import { truncateAddress } from '@/lib/addressUtils';

import s from './reserves.module.css';

/** A contract or account: its short address, linked to the explorer where there is one, and a copy button. */
export default function AddressLink({ address, label }: { address: Address; label: string }) {
  const [copied, setCopied] = useState(false);
  const short = truncateAddress(address);
  // The devnet is served over plain http, where the browser offers no clipboard.
  const canCopy = typeof navigator !== 'undefined' && navigator.clipboard != null;

  return (
    <span className={s.address} title={address} data-address={address.toLowerCase()}>
      {EXPLORER_URL != null ? (
        <a href={`${EXPLORER_URL}/address/${address}`} target="_blank" rel="noopener noreferrer">
          {short} ↗
        </a>
      ) : (
        <span>{short}</span>
      )}
      {canCopy && (
        <button
          type="button"
          aria-label={`copy ${label}`}
          onClick={() => {
            void navigator.clipboard.writeText(address).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
        </button>
      )}
    </span>
  );
}
