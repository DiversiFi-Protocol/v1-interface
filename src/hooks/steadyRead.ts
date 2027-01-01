import { useState } from 'react';

import { hashKey, type QueryKey, type UseQueryResult } from '@tanstack/react-query';

/*
 * What a page may say of a read that fails, and that it does not go on saying by itself: React Query takes its `isError`
 * back each time it asks again for something that never answered, so a note that follows `isError` goes for as long as
 * each new try runs, and comes back when that fails too.
 *
 * Plain version: a "this did not load" message stays on the screen until the thing loads.
 */

type Read<Answer> = Pick<
  UseQueryResult<Answer>,
  'data' | 'error' | 'errorUpdateCount' | 'isError' | 'isPlaceholderData'
>;

/** Whether a query has failed and not answered since. With an answer of its own, that is React Query's `isError`. */
export const hasReadFailed = ({
  data,
  errorUpdateCount,
  isError,
  isPlaceholderData,
}: Read<unknown>) => isError || (errorUpdateCount > 0 && (data === undefined || isPlaceholderData));

/** What a page shows of a query: its answer, and whether it has failed and not answered since. */
export const steadyRead = <Answer>(query: Read<Answer>) => ({
  data: query.data,
  isError: hasReadFailed(query),
});

type Kept<Answer> = {
  subject: string;
  data: Answer | undefined;
  isError: boolean;
  error: Error | null;
};

/**
 * The same for a query that starts over under a new key while it still asks after the same thing, as one does whose key
 * holds the block it reads: the new query has not failed yet, but the thing has not been read either. `subject` is the
 * key without the parts that move. Until the subject answers again, its error stays, and so does its last answer or the
 * placeholder that stood in for one, marked `isPlaceholderData`, which React Query drops when a query fails. A new
 * subject starts with neither.
 */
export function useSteadyRead<Answer>(query: Read<Answer>, subject: QueryKey) {
  const name = hashKey(subject);
  const [kept, setKept] = useState<Kept<Answer>>({
    subject: name,
    data: undefined,
    isError: false,
    error: null,
  });
  const before = kept.subject === name ? kept : undefined;
  const hasAnswered = query.data !== undefined && !query.isPlaceholderData;
  const now: Kept<Answer> = {
    subject: name,
    data: query.data === undefined ? before?.data : query.data,
    isError: hasReadFailed(query) || (!hasAnswered && before?.isError === true),
    error: query.error ?? (hasAnswered ? null : (before?.error ?? null)),
  };
  // Kept while rendering, not in an effect, so no render in between shows the page without what is kept.
  if (
    kept.subject !== now.subject ||
    kept.data !== now.data ||
    kept.isError !== now.isError ||
    kept.error !== now.error
  ) {
    setKept(now);
  }
  return {
    data: now.data,
    isError: now.isError,
    error: now.error,
    isPlaceholderData: now.data !== undefined && !hasAnswered,
  };
}
