import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  ExecutionRevertedError,
} from 'viem';

/**
 * The revert a contract call ended in, when the contract itself raised it.
 *
 * viem wraps a revert several layers deep, and wraps a node's own failures - a rate limit, a 5xx,
 * a dropped connection - in the same outer error. Only the revert is the contract's answer; the
 * rest says nothing about what the contract would do, so it is undefined here.
 *
 * Plain version: this tells apart "the contract said no" from "the network did not answer".
 */
export const contractRevertOf = (error: unknown): ContractFunctionRevertedError | undefined => {
  if (!(error instanceof BaseError)) return undefined;
  const revert = error.walk((inner) => inner instanceof ContractFunctionRevertedError);
  return revert instanceof ContractFunctionRevertedError ? revert : undefined;
};

/**
 * The node's word that a call reverted, when it gave no revert data for viem to decode: a
 * geth-style node answers a bare `require` with code -32000 and "execution reverted" alone.
 *
 * Plain version: the contract said no without saying why.
 */
export const datalessRevertOf = (error: unknown): ExecutionRevertedError | undefined => {
  if (!(error instanceof BaseError)) return undefined;
  const revert = error.walk((inner) => inner instanceof ExecutionRevertedError);
  return revert instanceof ExecutionRevertedError ? revert : undefined;
};

/**
 * The custom error a contract reverted with, by name, when viem could decode it against the ABI.
 * Undefined for a node failure and for a revert whose reason did not decode, since neither names
 * anything a caller can act on.
 */
export const contractRevertName = (error: unknown): string | undefined =>
  contractRevertOf(error)?.data?.errorName;

/**
 * Whether a failed call is the contract saying no, as opposed to the call not getting through.
 *
 * A revert, or an answer with no data at all (a contract that does not have the function, or no
 * contract), is the chain's answer. A transport error, a timeout or a rate limit says nothing
 * about the contract, and is never read as "this vault does not support that".
 */
export const isContractAnswer = (error: unknown) =>
  error instanceof BaseError &&
  error.walk(
    (inner) =>
      inner instanceof ContractFunctionRevertedError ||
      inner instanceof ContractFunctionZeroDataError
  ) != null;
