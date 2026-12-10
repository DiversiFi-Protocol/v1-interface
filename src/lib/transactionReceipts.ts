import { toast } from 'sonner';
import {
  type Address,
  BlockNotFoundError,
  type Hash,
  type Hex,
  TransactionNotFoundError,
  type TransactionReceipt,
  TransactionReceiptNotFoundError,
} from 'viem';

/**
 * How long a sent transaction may go unconfirmed before the user is told that it is still
 * pending. Long enough that an ordinary confirmation never triggers it (a mainnet block is
 * twelve seconds), short enough that nobody sits in silence wondering whether to resend.
 */
export const STILL_PENDING_NOTICE_AFTER_MS = 60_000;

/** How often to look for the receipt when the client does not say. viem's own default. */
export const DEFAULT_RECEIPT_POLLING_INTERVAL_MS = 4_000;

/**
 * How long to pause before looking again after the node failed to answer, doubling from the first
 * figure on each failure in a row up to the second. Short enough that a one-off rate limit costs a
 * second, long enough that a node that is down is not hammered while it recovers.
 */
export const RECEIPT_WAIT_RETRY_FIRST_DELAY_MS = 1_000;
export const RECEIPT_WAIT_RETRY_MAX_DELAY_MS = 30_000;

/**
 * How many times to look for the transaction that took a sent transaction's place before saying it
 * cannot be found. The node that says the nonce is used can be ahead of the one serving blocks.
 */
export const REPLACEMENT_SEARCH_ATTEMPTS = 5;

/** The most blocks one search for a replacement reads, so a long outage cannot mean thousands. */
export const REPLACEMENT_SEARCH_MAX_BLOCKS = 256;

/** The parts of a transaction that say who sent it, at which nonce, and what it does. */
type TransactionView = {
  hash: Hash;
  from: Address;
  nonce: number;
  to: Address | null;
  value: bigint;
  input: Hex;
};

type ReceiptPollingClient = {
  pollingInterval?: number;
  getTransactionReceipt: (parameters: { hash: Hash }) => Promise<TransactionReceipt>;
  getTransaction: (parameters: { hash: Hash }) => Promise<TransactionView>;
  getTransactionCount: (parameters: { address: Address; blockTag: 'latest' }) => Promise<number>;
  getBlockNumber: (parameters: { cacheTime: number }) => Promise<bigint>;
  getBlock: (parameters: {
    blockNumber: bigint;
    includeTransactions: true;
  }) => Promise<{ transactions: readonly (TransactionView | Hash)[] }>;
};

/**
 * A transaction that was sent but did not happen as sent, stated in words someone can act on.
 *
 * Its message is written for the person who signed it, so callers can show it as it is.
 */
export class TransactionNotConfirmedError extends Error {
  readonly reason: 'cancelled' | 'replaced' | 'unfollowable';
  readonly replacementHash?: Hash;

  constructor(
    message: string,
    reason: TransactionNotConfirmedError['reason'],
    replacementHash?: Hash
  ) {
    super(message);
    this.name = 'TransactionNotConfirmedError';
    this.reason = reason;
    this.replacementHash = replacementHash;
  }
}

const sentenceStart = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const sameAddress = (a: Address | null, b: Address | null) =>
  a == null || b == null ? a === b : a.toLowerCase() === b.toLowerCase();

/** The pause after `failuresInARow` failures: the first delay, doubled per failure, up to the cap. */
const pauseAfterFailures = (failuresInARow: number) =>
  Math.min(
    RECEIPT_WAIT_RETRY_FIRST_DELAY_MS * 2 ** Math.max(failuresInARow - 1, 0),
    RECEIPT_WAIT_RETRY_MAX_DELAY_MS
  );

/**
 * A timer of this module's own rather than `lib/sleep`, which tests stub out to skip wallet delays;
 * a stubbed pause here would turn a pending transaction into a loop that never yields.
 */
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type PollOutcome =
  | { kind: 'confirmed'; receipt: TransactionReceipt }
  | { kind: 'pending' }
  /** Its nonce is used, but the transaction that used it was not found in the blocks read. */
  | { kind: 'replacement-not-found' };

/**
 * Waits for `hash` to confirm, and is the only place in the app that does.
 *
 * It looks for the receipt itself, once per polling interval, until one of three things is true:
 *
 * - the transaction confirmed as sent, and its receipt is returned;
 * - the wallet sped it up - the same call at a higher fee under a new hash - and the speed-up's
 *   receipt is returned, so what follows it points at the transaction that actually landed;
 * - the wallet cancelled it or sent something else in its place, and it throws
 *   `TransactionNotConfirmedError` saying so, rather than reporting the cancel's success as the
 *   transaction's.
 *
 * Nothing else ends the wait. There is no deadline, and an error from the node - a rate limit, a
 * 5xx, a dropped connection - only pauses it for a time that doubles to a cap. Giving up on a
 * transaction that is still pending is what re-enabled the button that sent it, so the natural
 * response was to send it again. Once a transaction has been pending for a minute, a notice says
 * so and tells the user not to resend; it is taken down when the wait ends, however it ends.
 *
 * A replacement is recognised the way viem recognises one: while the transaction is pending its
 * sender, nonce and call are recorded, with the block the chain was at. When its hash disappears
 * and its sender's nonce has been used, the blocks since are searched for the transaction at that
 * nonce, and compared with the original.
 *
 * It does not use viem's `waitForTransactionReceipt`. In viem 2.23.4 that wait shares one watcher
 * between every wait on the same hash, and its timeout rejects the wait without unregistering it,
 * so after a timed-out wait and one node error every later wait on the hash starts no watcher at
 * all. A loop this function owns, and stops when it settles, has no such state.
 *
 * Plain version: after you sign, this keeps asking the network whether your transaction has gone
 * through. If the network does not answer, it waits a little and asks again, and it never gives up
 * while the transaction could still go through. If you speed it up in your wallet, it follows the
 * faster copy. If you cancel it or send something else in its place, it tells you it did not
 * happen, instead of saying it worked.
 *
 * `description` names the transaction in those messages, e.g. "your claim".
 */
export async function waitForTransactionConfirmation({
  client,
  hash,
  description,
}: {
  client: ReceiptPollingClient | undefined;
  hash: Hash;
  description: string;
}): Promise<TransactionReceipt> {
  if (client == null) {
    throw new TransactionNotConfirmedError(
      `${sentenceStart(description)} was sent, but this page can’t follow it, so check your wallet.`,
      'unfollowable'
    );
  }

  const pollingInterval = client.pollingInterval ?? DEFAULT_RECEIPT_POLLING_INTERVAL_MS;
  let lastSeenPending: (TransactionView & { atBlock: bigint }) | undefined;

  const receiptOf = async (transactionHash: Hash) => {
    try {
      return await client.getTransactionReceipt({ hash: transactionHash });
    } catch (error) {
      if (error instanceof TransactionReceiptNotFoundError) return undefined;
      throw error;
    }
  };

  const pendingTransaction = async () => {
    try {
      return await client.getTransaction({ hash });
    } catch (error) {
      if (error instanceof TransactionNotFoundError) return undefined;
      throw error;
    }
  };

  /** The transaction `sent.from` mined at `sent.nonce`, searching from the block it was pending at. */
  const transactionAtNonce = async (sent: TransactionView & { atBlock: bigint }) => {
    const latestBlock = await client.getBlockNumber({ cacheTime: 0 });
    const lastBlock = sent.atBlock + BigInt(REPLACEMENT_SEARCH_MAX_BLOCKS) - 1n;
    for (
      let blockNumber = sent.atBlock;
      blockNumber <= latestBlock && blockNumber <= lastBlock;
      blockNumber++
    ) {
      let transactions: readonly (TransactionView | Hash)[];
      try {
        ({ transactions } = await client.getBlock({ blockNumber, includeTransactions: true }));
      } catch (error) {
        if (error instanceof BlockNotFoundError) return undefined;
        throw error;
      }
      const atNonce = transactions.find(
        (transaction): transaction is TransactionView =>
          typeof transaction !== 'string' &&
          sameAddress(transaction.from, sent.from) &&
          transaction.nonce === sent.nonce
      );
      if (atNonce != null) return atNonce;
    }
    return undefined;
  };

  const pollOnce = async (): Promise<PollOutcome> => {
    const receipt = await receiptOf(hash);
    if (receipt != null) return { kind: 'confirmed', receipt };

    const blockBeforeLookup = await client.getBlockNumber({ cacheTime: 0 });
    const pending = await pendingTransaction();
    if (pending != null) {
      const { from, nonce, to, value, input } = pending;
      lastSeenPending = { hash, from, nonce, to, value, input, atBlock: blockBeforeLookup };
      return { kind: 'pending' };
    }
    const sent = lastSeenPending;
    if (sent == null) return { kind: 'pending' };

    const confirmedNonce = await client.getTransactionCount({
      address: sent.from,
      blockTag: 'latest',
    });
    if (confirmedNonce <= sent.nonce) return { kind: 'pending' };

    const receiptMinedMeanwhile = await receiptOf(hash);
    if (receiptMinedMeanwhile != null) return { kind: 'confirmed', receipt: receiptMinedMeanwhile };

    const tookItsPlace = await transactionAtNonce(sent);
    if (tookItsPlace == null) return { kind: 'replacement-not-found' };

    if (tookItsPlace.hash.toLowerCase() === hash.toLowerCase()) {
      const ownReceipt = await receiptOf(hash);
      return ownReceipt == null ? { kind: 'pending' } : { kind: 'confirmed', receipt: ownReceipt };
    }

    if (
      sameAddress(tookItsPlace.to, sent.to) &&
      tookItsPlace.value === sent.value &&
      tookItsPlace.input === sent.input
    ) {
      const speedUpReceipt = await receiptOf(tookItsPlace.hash);
      return speedUpReceipt == null
        ? { kind: 'pending' }
        : { kind: 'confirmed', receipt: speedUpReceipt };
    }

    if (sameAddress(tookItsPlace.from, tookItsPlace.to) && tookItsPlace.value === 0n) {
      throw new TransactionNotConfirmedError(
        `${sentenceStart(description)} was cancelled from your wallet before it confirmed, so it did not happen.`,
        'cancelled',
        tookItsPlace.hash
      );
    }

    throw new TransactionNotConfirmedError(
      `${sentenceStart(description)} was replaced by a different transaction from your wallet.`,
      'replaced',
      tookItsPlace.hash
    );
  };

  const pollUntilSettled = async (): Promise<TransactionReceipt> => {
    let nodeFailuresInARow = 0;
    let replacementSearches = 0;
    for (;;) {
      let outcome: PollOutcome;
      try {
        outcome = await pollOnce();
      } catch (error) {
        if (error instanceof TransactionNotConfirmedError) throw error;
        nodeFailuresInARow += 1;
        await pause(pauseAfterFailures(nodeFailuresInARow));
        continue;
      }
      nodeFailuresInARow = 0;

      if (outcome.kind === 'confirmed') return outcome.receipt;

      if (outcome.kind === 'replacement-not-found') {
        replacementSearches += 1;
        if (replacementSearches >= REPLACEMENT_SEARCH_ATTEMPTS) {
          throw new TransactionNotConfirmedError(
            `${sentenceStart(description)} was replaced by a different transaction, so check your wallet.`,
            'replaced'
          );
        }
        await pause(pauseAfterFailures(replacementSearches));
        continue;
      }

      replacementSearches = 0;
      await pause(pollingInterval);
    }
  };

  const stillPendingNoticeId = `still-pending-${hash}`;
  const stillPendingNotice = setTimeout(() => {
    toast.loading(`Still waiting for ${description} to confirm`, {
      id: stillPendingNoticeId,
      duration: Infinity,
      description: 'Sent and waiting to confirm, so there’s no need to send it again.',
    });
  }, STILL_PENDING_NOTICE_AFTER_MS);

  try {
    return await pollUntilSettled();
  } finally {
    clearTimeout(stillPendingNotice);
    toast.dismiss(stillPendingNoticeId);
  }
}
