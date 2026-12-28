import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const ONLY_A_CHECKED_WALLET =
  'Take the wallet from useTransactingWallet, which lets an account send only once it may transact.';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'node_modules',
      'build',
      'coverage',
      '.e2e',
      '.wrangler',
      'test-results',
      'playwright-report',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  // Every request to sign or send goes through the one hook that checks the account may transact, so nothing else in
  // the app takes a wallet, or a hook that sends by itself.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/hooks/useTransactingWallet.ts', 'src/lib/transacting/checkedWallet.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'wagmi',
              importNames: [
                'useWalletClient',
                'useConnectorClient',
                'useSignMessage',
                'useSignTypedData',
                'useSendTransaction',
                'useWriteContract',
                'useContractWrite',
                'useDeployContract',
                'useSendCalls',
              ],
              message: ONLY_A_CHECKED_WALLET,
            },
            {
              name: 'viem',
              importNames: ['createWalletClient', 'walletActions'],
              message: ONLY_A_CHECKED_WALLET,
            },
          ],
          patterns: [
            {
              group: [
                'wagmi/actions',
                'wagmi/codegen',
                'wagmi/experimental',
                '@wagmi/core',
                '@wagmi/core/*',
                'viem/actions',
              ],
              message: ONLY_A_CHECKED_WALLET,
            },
          ],
        },
      ],
    },
  }
);
