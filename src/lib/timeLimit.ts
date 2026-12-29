/**
 * Gives a request up, the reading of its answer included, when it takes over `milliseconds`. Not
 * `AbortSignal.timeout`, which iPhones have only from iOS 16: without it every check would fail there.
 */
export const timeLimit = (milliseconds: number) => {
  const request = new AbortController();
  setTimeout(() => request.abort(), milliseconds);
  return request.signal;
};
