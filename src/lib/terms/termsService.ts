import { CURRENT_TERMS } from '@/terms/currentVersion';
import { type Address, getAddress, type Hex } from 'viem';

import { envVar } from '@/constants/environment';

import { timeLimit } from '@/lib/timeLimit';

import { termsMessage } from './termsMessage';

/*
 * The signed-terms service (dfi-indexer, docs/reference/terms.md): it says whether an account has accepted a version
 * of the terms, and checks and saves a signed acceptance.
 */

const ANSWER_WITHIN_MS = 10_000;

/** The service checked the signature and it is not this account's, or not yet complete for a shared wallet. */
export class SignatureRefusedError extends Error {}

const ask = async (path: string, request?: RequestInit) => {
  if (envVar.termsServiceUrl == null) throw new Error('This build names no terms service.');
  const response = await fetch(`${envVar.termsServiceUrl}/v1/acceptances${path}`, {
    ...request,
    signal: timeLimit(ANSWER_WITHIN_MS),
  });
  if (response.status === 403) throw new SignatureRefusedError();
  if (!response.ok) throw new Error(`The terms service answered ${response.status}.`);
  const { accepted } = (await response.json()) as { accepted?: unknown };
  if (typeof accepted !== 'boolean') throw new Error('The terms service gave no answer.');
  return accepted;
};

/** Whether `account` has accepted the current terms. Throws when the service does not say. */
export const readAcceptance = (account: Address) =>
  ask(`/${CURRENT_TERMS.sha256}/${getAddress(account)}`);

/** Has the service check and save the signed acceptance. Throws unless it says it holds one. */
export const saveAcceptance = async (account: Address, signature: Hex) => {
  const accepted = await ask('', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      account: getAddress(account),
      message: termsMessage(account),
      signature,
    }),
  });
  if (!accepted) throw new Error('The terms service did not save the acceptance.');
};
