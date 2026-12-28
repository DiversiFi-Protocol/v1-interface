import { CURRENT_TERMS } from '@/terms/currentVersion';
import { type Address, getAddress } from 'viem';

/** The address the signed message names, on every copy of the site: the one place the terms are published. */
export const TERMS_ADDRESS = 'https://app.diversifi.tech/terms';

/**
 * What an account signs to accept the current terms. The terms service builds the same text and refuses a signature
 * of any other (dfi-indexer, docs/reference/terms.md), so the two agree to the byte. It holds no time or random value:
 * a shared wallet collects its owners' signatures over days, and hands them back only for the same text.
 */
export const termsMessage = (account: Address) =>
  [
    `DiversiFi terms, version ${CURRENT_TERMS.version}`,
    '',
    "I have read and accept the DiversiFi General Terms and, for each DiversiFi product I use, that product's terms.",
    'I meet the eligibility rules in those terms.',
    '',
    `Account: ${getAddress(account)}`,
    `Terms: ${TERMS_ADDRESS}`,
    `Fingerprint: ${CURRENT_TERMS.sha256}`,
    '',
    'Signing is free and sends no transaction.',
  ].join('\n');
