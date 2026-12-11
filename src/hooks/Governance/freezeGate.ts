import type { GovernanceHolder } from '@/hooks/Governance/roleHolders';

/**
 * Who could let a protocol contract be frozen, as the "always open" exit and burn say it (fuzz
 * finding N3-31): the accounts that can take a contract off the never-freeze list or point a token
 * at another list, read from the chain. The clause says "timelocked" only when every one of them
 * is a timelock, and says the change can take effect at once when any of them is a plain account,
 * as "Who runs DFiUSD" and "Who runs this fund" say of that account. Undefined holders (not read
 * yet, or from a role history that did not wholly read) make no claim about a wait.
 *
 * Plain version: the page only promises a waiting period before a freeze when the chain shows
 * every key that could allow one has to wait.
 */
export const freezeGate = (holders: readonly GovernanceHolder[] | undefined) => {
  if (holders == null) return { clause: 'which governance must first allow', timelocked: false };
  if (holders.length === 0) return { clause: 'which no account can allow now', timelocked: false };
  if (holders.every((holder) => holder.kind === 'timelock')) {
    return { clause: 'which governance can allow only through its timelock', timelocked: true };
  }
  return {
    clause: 'which a governance key can allow at once',
    timelocked: false,
  };
};
