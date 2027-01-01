import {
  type Address,
  createWalletClient,
  encodeFunctionData,
  getAddress,
  hashMessage,
  type Hex,
  hexToBigInt,
  http,
  parseAbi,
  parseEventLogs,
  zeroAddress,
} from 'viem';
import { generatePrivateKey, type PrivateKeyAccount, privateKeyToAccount } from 'viem/accounts';
import { hardhat } from 'viem/chains';

import { ACCOUNTS, publicClient, RPC_URL, sendAs, testClient } from './chain';
import { MainnetRecording } from './mainnetRecording';
import type { WalletAnswer, WalletRequest } from './wallet';

/**
 * A 2 of 3 Safe on the private chain, with the code Safe 1.4.1 has on Ethereum mainnet, recorded, at its mainnet
 * addresses. Call it inside `onSnapshot`, whose revert takes the contracts away again.
 */
const SAFE_1_4_1 = {
  singleton: '0x41675C099F32341bf84BFc5382aF534df5C7461a',
  proxyFactory: '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67',
  fallbackHandler: '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99',
} as const;
const OWNERS_NEEDED = 2;

const singletonAbi = parseAbi([
  'function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)',
  'function nonce() view returns (uint256)',
  'function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool success)',
]);
const proxyFactoryAbi = parseAbi([
  'function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address proxy)',
  'event ProxyCreation(address indexed proxy, address singleton)',
]);
const SAFE_TX = [
  { name: 'to', type: 'address' },
  { name: 'value', type: 'uint256' },
  { name: 'data', type: 'bytes' },
  { name: 'operation', type: 'uint8' },
  { name: 'safeTxGas', type: 'uint256' },
  { name: 'baseGas', type: 'uint256' },
  { name: 'gasPrice', type: 'uint256' },
  { name: 'gasToken', type: 'address' },
  { name: 'refundReceiver', type: 'address' },
  { name: 'nonce', type: 'uint256' },
] as const;

/** A Safe checks its owners' signatures in the order of their addresses. */
const byAddress = (first: Address, second: Address) =>
  hexToBigInt(first) < hexToBigInt(second) ? -1 : 1;

export const makeSafe = async () => {
  const mainnetCode = await MainnetRecording.open('safe');
  for (const address of Object.values(SAFE_1_4_1)) {
    await testClient.setCode({ address, bytecode: await mainnetCode.codeAt(address) });
  }
  const owners = [1, 2, 3].map(() => privateKeyToAccount(generatePrivateKey()));
  const setup = encodeFunctionData({
    abi: singletonAbi,
    functionName: 'setup',
    args: [
      owners.map((owner) => owner.address),
      BigInt(OWNERS_NEEDED),
      zeroAddress,
      '0x',
      SAFE_1_4_1.fallbackHandler,
      zeroAddress,
      0n,
      zeroAddress,
    ],
  });
  const { logs } = await sendAs(ACCOUNTS.operator, {
    address: SAFE_1_4_1.proxyFactory,
    abi: proxyFactoryAbi,
    functionName: 'createProxyWithNonce',
    args: [SAFE_1_4_1.singleton, setup, 0n],
  });
  const [created] = parseEventLogs({ abi: proxyFactoryAbi, eventName: 'ProxyCreation', logs });
  return { address: getAddress(created.args.proxy), owners };
};

/**
 * The Safe's wallet, as an owner's phone runs it. Asked for a signature, it has the owner holding the phone sign, keeps
 * each owner's signature by the message, and answers only once enough owners have signed the same one. Asked to send,
 * two owners sign the Safe's transaction and one of the chain's accounts sends it.
 */
export class SafeWallet {
  /** The owner holding the phone. */
  present: PrivateKeyAccount;
  /** Whether it hands back what it has at once, as a wallet that does not wait for the other owners would. */
  answersEarly = false;
  private readonly signatures = new Map<Hex, Map<Address, Hex>>();

  constructor(private readonly safe: Awaited<ReturnType<typeof makeSafe>>) {
    this.present = safe.owners[0];
  }

  readonly answer = async ({
    method,
    params,
  }: WalletRequest): Promise<WalletAnswer | undefined> => {
    if (method === 'personal_sign') return this.signMessage(params[0] as Hex);
    if (method === 'eth_sendTransaction') {
      return { result: await this.send(params[0] as { to: Address; data: Hex; value?: Hex }) };
    }
    return undefined;
  };

  private async signMessage(message: Hex): Promise<WalletAnswer> {
    const messageHash = hashMessage({ raw: message });
    const signed = this.signatures.get(messageHash) ?? new Map<Address, Hex>();
    this.signatures.set(messageHash, signed);
    signed.set(
      this.present.address,
      await this.present.signTypedData({
        domain: { chainId: hardhat.id, verifyingContract: this.safe.address },
        types: { SafeMessage: [{ name: 'message', type: 'bytes' }] },
        primaryType: 'SafeMessage',
        message: { message: messageHash },
      })
    );
    if (signed.size < OWNERS_NEEDED && !this.answersEarly) return new Promise(() => {});
    return { result: joined(signed) };
  }

  private async send({ to, data, value }: { to: Address; data: Hex; value?: Hex }) {
    const { address, owners } = this.safe;
    const transaction = {
      to,
      value: value == null ? 0n : hexToBigInt(value),
      data,
      operation: 0,
      safeTxGas: 0n,
      baseGas: 0n,
      gasPrice: 0n,
      gasToken: zeroAddress,
      refundReceiver: zeroAddress,
    };
    const nonce = await publicClient.readContract({
      address,
      abi: singletonAbi,
      functionName: 'nonce',
    });
    const signed = new Map<Address, Hex>();
    for (const owner of owners.slice(0, OWNERS_NEEDED)) {
      signed.set(
        owner.address,
        await owner.signTypedData({
          domain: { chainId: hardhat.id, verifyingContract: address },
          types: { SafeTx: SAFE_TX },
          primaryType: 'SafeTx',
          message: { ...transaction, nonce },
        })
      );
    }
    const executor = createWalletClient({
      account: ACCOUNTS.operator,
      chain: hardhat,
      transport: http(RPC_URL),
    });
    return executor.writeContract({
      address,
      abi: singletonAbi,
      functionName: 'execTransaction',
      args: [
        transaction.to,
        transaction.value,
        transaction.data,
        transaction.operation,
        transaction.safeTxGas,
        transaction.baseGas,
        transaction.gasPrice,
        transaction.gasToken,
        transaction.refundReceiver,
        joined(signed),
      ],
    });
  }
}

const joined = (signatures: Map<Address, Hex>): Hex =>
  `0x${[...signatures]
    .sort(([first], [second]) => byAddress(first, second))
    .map(([, signature]) => signature.slice(2))
    .join('')}`;
