import type { Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Address,
  decodeFunctionData,
  decodeFunctionResult,
  encodeAbiParameters,
  encodeFunctionData,
  getAbiItem,
  type Hex,
  multicall3Abi,
  numberToHex,
  toFunctionSelector,
} from 'viem';
import { mainnet } from 'viem/chains';

/**
 * Ethereum mainnet as the mainnet build reads it, answered from a recording: what a public RPC said at one block, one
 * entry per contract read, so the browser specs of that build see real balances and prices and need no network.
 *
 * To record again, after the app reads something new or to take a newer block, run the spec with
 * `E2E_RECORD_MAINNET_RPC` set to a public Ethereum RPC, such as https://ethereum-rpc.publicnode.com. Each recording
 * the spec opens is then asked for afresh at the newest block and written over the saved one.
 *
 * Plain version: a saved copy of what the real blockchain answered, so the tests can use real numbers offline.
 */
const RECORD_FROM = process.env.E2E_RECORD_MAINNET_RPC;

/** The app's own provider for mainnet (`src/providers/Web3Provider.tsx`). */
const APP_RPC = /^https:\/\/eth-mainnet\.g\.alchemy\.com\//;
const AGGREGATE3 = getAbiItem({ abi: multicall3Abi, name: 'aggregate3' });
const AGGREGATE3_SELECTOR = toFunctionSelector(AGGREGATE3);

/** `code` is keyed by lower-case address, `answers` by `readKey`; a null answer is a read that reverted. */
type Recording = {
  block: Record<string, unknown> & { number: Hex };
  code: Record<string, Hex>;
  answers: Record<string, Hex | null>;
};
type Read = { target: Address; callData: Hex };
type RpcRequest = { id: number; method: string; params: unknown[] };

const readKey = ({ target, callData }: Read) => `${target} ${callData}`.toLowerCase();

const askNetwork = async (method: string, params: unknown[]) => {
  const response = await fetch(RECORD_FROM!, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`The RPC to record from answered ${response.status}.`);
  const { result, error } = (await response.json()) as {
    result?: unknown;
    error?: { message: string };
  };
  if (error != null) throw new Error(`The RPC to record from answered: ${error.message}`);
  return result;
};

export class MainnetRecording {
  private constructor(
    private readonly path: string,
    private readonly recording: Recording
  ) {}

  /** The recording `name`, the same one for every test of a spec, so a new recording gathers what each of them reads. */
  static open(name: string) {
    const opened = MainnetRecording.opened.get(name) ?? MainnetRecording.load(name);
    MainnetRecording.opened.set(name, opened);
    return opened;
  }

  private static readonly opened = new Map<string, Promise<MainnetRecording>>();

  private static async load(name: string) {
    const path = fileURLToPath(new URL(`./recordings/${name}.json`, import.meta.url));
    if (RECORD_FROM == null) {
      return new MainnetRecording(path, JSON.parse(readFileSync(path, 'utf8')) as Recording);
    }
    const newest = (await askNetwork('eth_getBlockByNumber', [
      'latest',
      false,
    ])) as Recording['block'];
    const block = { ...newest, transactions: [], withdrawals: [] };
    return new MainnetRecording(path, { block, code: {}, answers: {} });
  }

  /** What the contract at `target` answered to `callData`, for a spec to work its expected figures out from. */
  answer(target: Address, callData: Hex): Hex {
    const answer = this.recording.answers[readKey({ target, callData })];
    if (answer == null) throw new Error(`No recorded answer of ${target} to ${callData}.`);
    return answer;
  }

  /** The recorded block's time, in seconds. */
  get blockTime() {
    return BigInt(this.recording.block.timestamp as Hex);
  }

  /**
   * Answers the page's requests to the app's mainnet provider. `change` may stand another answer in for a read, null
   * making it revert; `refuse` makes the provider refuse every request that reads that contract, whole.
   */
  async serve(
    page: Page,
    {
      change = (_read, answer) => answer,
      refuse,
    }: { change?: (read: Read, answer: Hex | null) => Hex | null; refuse?: Address } = {}
  ) {
    const answersTo = async (reads: readonly Read[]) => {
      if (RECORD_FROM != null) await this.record(reads);
      return reads.map((read) => {
        const answer = this.recording.answers[readKey(read)];
        if (answer === undefined) throw new Error(`The page read ${readKey(read)}, not recorded.`);
        return change(read, answer);
      });
    };
    await page.route(APP_RPC, async (route) => {
      const { id, method, params } = route.request().postDataJSON() as RpcRequest;
      const answerWith = (body: object) => route.fulfill({ json: { jsonrpc: '2.0', id, ...body } });
      if (method === 'eth_chainId') return answerWith({ result: numberToHex(mainnet.id) });
      if (method === 'eth_blockNumber') return answerWith({ result: this.recording.block.number });
      if (method === 'eth_getBlockByNumber') return answerWith({ result: this.recording.block });
      if (method === 'eth_getCode') {
        return answerWith({ result: await this.codeAt(params[0] as Address) });
      }
      if (method !== 'eth_call') {
        return answerWith({ error: { code: -32601, message: `${method} is not recorded` } });
      }

      const { to, data } = params[0] as { to: Address; data: Hex };
      if (refuse != null && data.toLowerCase().includes(refuse.slice(2).toLowerCase())) {
        return answerWith({ error: { code: -32000, message: 'refused by the test' } });
      }
      if (!data.startsWith(AGGREGATE3_SELECTOR)) {
        const [answer] = await answersTo([{ target: to, callData: data }]);
        return answerWith(
          answer == null
            ? { error: { code: 3, message: 'execution reverted', data: '0x' } }
            : { result: answer }
        );
      }
      const { args } = decodeFunctionData({ abi: multicall3Abi, data });
      const answers = await answersTo(args[0]);
      return answerWith({
        result: encodeAbiParameters(AGGREGATE3.outputs, [
          answers.map((answer) => ({ success: answer != null, returnData: answer ?? '0x' })),
        ]),
      });
    });
  }

  /** The code at `address`. */
  async codeAt(address: Address) {
    const { block, code } = this.recording;
    const key = address.toLowerCase();
    if (code[key] == null && RECORD_FROM != null) {
      code[key] = (await askNetwork('eth_getCode', [address, block.number])) as Hex;
      this.save();
    }
    if (code[key] == null) throw new Error(`The code at ${address} is not recorded.`);
    return code[key];
  }

  /** Asks the network, in one call at the recorded block, for the reads not recorded yet, and saves the answers. */
  private async record(reads: readonly Read[]) {
    const { answers, block } = this.recording;
    const missing = reads.filter((read) => !(readKey(read) in answers));
    if (missing.length === 0) return;
    const answered = await askNetwork('eth_call', [
      {
        to: mainnet.contracts.multicall3.address,
        data: encodeFunctionData({
          abi: multicall3Abi,
          functionName: 'aggregate3',
          args: [missing.map((read) => ({ ...read, allowFailure: true }))],
        }),
      },
      block.number,
    ]);
    decodeFunctionResult({
      abi: multicall3Abi,
      functionName: 'aggregate3',
      data: answered as Hex,
    }).forEach(({ success, returnData }, index) => {
      answers[readKey(missing[index])] = success ? returnData : null;
    });
    this.save();
  }

  private save() {
    const { block, code, answers } = this.recording;
    const sorted = Object.fromEntries(Object.entries(answers).sort());
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, `${JSON.stringify({ block, code, answers: sorted }, null, 1)}\n`);
  }
}
