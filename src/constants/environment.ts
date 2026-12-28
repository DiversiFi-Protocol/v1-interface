import { hardhat, mainnet, sepolia } from 'viem/chains';

class EnvVar {
  private WALLETCONNECT_PROJECT_ID = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;
  private CHAIN_ID = import.meta.env.VITE_CHAIN_ID;
  private APP_ENV = import.meta.env.VITE_APP_ENV;
  private LOCAL_RPC_URL = import.meta.env.VITE_LOCAL_RPC_URL;
  private LOCAL_VAULTS = import.meta.env.VITE_LOCAL_VAULTS;
  private LOCAL_DEPLOYMENT = import.meta.env.VITE_LOCAL_DEPLOYMENT;
  private LOCAL_EXTRA_FUND_RECORDS = import.meta.env.VITE_LOCAL_EXTRA_FUND_RECORDS;
  private INDEXER_URL = import.meta.env.VITE_INDEXER_URL;
  private TERMS_SERVICE_URL = import.meta.env.VITE_TERMS_SERVICE_URL;

  get walletConnectProjectId() {
    return this.WALLETCONNECT_PROJECT_ID;
  }

  get chainId(): 1 | 31337 | 11155111 {
    if (!this.CHAIN_ID) {
      throw new Error('VITE_CHAIN_ID is missing from environment variables');
    }

    if (
      ![mainnet.id.toString(), sepolia.id.toString(), hardhat.id.toString()].includes(this.CHAIN_ID)
    ) {
      throw new Error('CHAIN_ID is not valid');
    }

    return parseInt(this.CHAIN_ID, 10) as 1 | 31337 | 11155111;
  }

  get appEnv() {
    return this.APP_ENV;
  }

  /**
   * The local chain's (31337) RPC address; the hardhat default when unset. A path, such as `/chain-rpc`, is on the
   * address the page was opened at, where the dev server forwards it to the chain (`vite.config.ts`), so the page
   * reaches the chain from a phone or another computer as well as from this one.
   */
  get localRpcUrl(): string {
    const configured = this.LOCAL_RPC_URL || 'http://127.0.0.1:8545/';
    return configured.startsWith('/')
      ? new URL(configured, window.location.origin).href
      : configured;
  }

  /**
   * The local chain's vault list, as JSON in the shape `parseVaultList` reads, or undefined when unset. Only the
   * local chain reads it; a public network's list is fixed in `constants/vaults.ts`.
   */
  get localVaultList(): string | undefined {
    return this.LOCAL_VAULTS || undefined;
  }

  /**
   * The local chain's deployment record, as JSON in the shape `parseLocalDeployment` reads (the DiversiFi world's
   * `deployment.json`), or undefined when unset. Only the local chain reads it; a public network's DFiUSD addresses
   * are fixed in `constants/contracts.ts` and `constants/tokens.ts`.
   */
  get localDeploymentRecord(): string | undefined {
    return this.LOCAL_DEPLOYMENT || undefined;
  }

  /**
   * Further deployment records, each naming one more savings fund on the same reserve, as a JSON array; or
   * undefined when unset. Only the local chain reads it.
   */
  get localExtraFundRecords(): string | undefined {
    return this.LOCAL_EXTRA_FUND_RECORDS || undefined;
  }

  /** The history indexer's address without a trailing slash, or undefined when this build has none. */
  get indexerUrl(): string | undefined {
    return this.INDEXER_URL?.trim().replace(/\/+$/, '') || undefined;
  }

  /**
   * The signed-terms service's address without a trailing slash, or undefined when this build has none, which only a
   * build for the local chain may (`scripts/termsVersion.ts`).
   */
  get termsServiceUrl(): string | undefined {
    return this.TERMS_SERVICE_URL?.trim().replace(/\/+$/, '') || undefined;
  }
}

export const envVar = new EnvVar();

/**
 * Whether this build carries the devnet wallet (`src/devnet/devnetWallet.ts`): only a build for the local chain
 * (31337) with `VITE_DEVNET_WALLET=true`, and never one in the mainnet or testnet mode, whatever its environment says.
 *
 * Read from `import.meta.env` here rather than through `envVar`, because Vite writes these values into the bundle as
 * literals: on every other build this is the constant `false`, and the bundler drops the wallet's code altogether.
 */
export const DEVNET_WALLET_IN_BUILD =
  import.meta.env.MODE !== 'mainnet' &&
  import.meta.env.MODE !== 'testnet' &&
  import.meta.env.VITE_CHAIN_ID === '31337' &&
  import.meta.env.VITE_DEVNET_WALLET === 'true';

/**
 * The devnet wallet's account roles, `index=label;index=label` (`src/devnet/devnetWallet.ts`), read only in a build
 * that carries the wallet, so no other bundle holds them; empty when unset.
 */
export const DEVNET_WALLET_LABELS: string = DEVNET_WALLET_IN_BUILD
  ? (import.meta.env.VITE_DEVNET_WALLET_LABELS ?? '')
  : '';
