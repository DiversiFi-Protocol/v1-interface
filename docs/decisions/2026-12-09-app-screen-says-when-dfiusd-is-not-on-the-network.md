# The app screen says when DFiUSD is not on the network

Status: superseded in part by `2026-12-10-dfiusd-section-on-the-devnet-through-the-v2-reserve-manager.md`: the devnet now has a reserve manager, so the notice shows only on a network without one.
Decided by Stephen, 2026-12-09, in the brief for the devnet wallet in v1-interface ("a short 'not on this chain' state is enough").

## Question

The local devnet (31337) has the USD Prime Vault but no DFiUSD pool, and v1's addresses for that chain are the zero address or addresses that, on a fresh devnet, belong to other contracts.
What should the swap, mint and redeem screen do there?

## Decision

On a network whose DFiUSD pool address is the zero address (`DFIUSD_POOL_ON_CHAIN`), the `/` route shows a short notice in the app frame, "DFiUSD is not on this network.", with a link to the Vaults section when the network lists any, instead of the swap, mint and redeem screen.

## Reasoning

The screen would otherwise read contracts that are not there, or worse, read a vault deployed at the address v1 lists for DFiUSD on that chain, and show figures that mean nothing.
A notice decided before the screen renders never mounts the reading hooks at all.

## Alternatives considered

- Making each reading hook fail gracefully on its own: rejected; the screen would still offer forms for a token that does not exist there.
- Deploying the DFiUSD pool on the devnet: out of scope; the devnet is for the vaults.

## Consequences

Mainnet and Sepolia, which have the pool, are unchanged.

Plain version: on the test network there is no DFiUSD, so the app page says so and points to the vaults instead of showing broken forms.
