#!/usr/bin/env bash
# The chain a devnet build served to other devices reads (docs/reference/devnet.md, "The devnet chain"): a local anvil
# holding the saved DiversiFi world (DFiUSD, its reserve and savings funds), with the USD Prime Vault deployed on it by
# dfi-vaults' own script, so the served app has both its DFiUSD section and the vault.
#
#   ./scripts/devnet-chain.sh up       # start anvil with the world and deploy USD Prime; nothing to do if it is ready
#   ./scripts/devnet-chain.sh reset    # empty the chain that answers and put the world and USD Prime on it in place
#   ./scripts/devnet-chain.sh fund     # give every test account on the chain that answers its test coins
#   ./scripts/devnet-chain.sh status
#
# DEVNET_CHAIN_RPC is the chain (default http://127.0.0.1:8555, the port dfi-vaults' script/usd-prime-devnet.sh gives
# its devnet). `up` starts anvil there in the background, under a machine-resources reservation, listening on
# 127.0.0.1 alone; it lives until it is stopped. Like dfi-vaults' own launcher, it runs in the dfi-vaults checkout and
# logs to its deployments/anvil-<port>.log, so the chain holds nothing in the copy of this repository that started it,
# which may be a worktree removed later. `up` refuses a chain that already answers without the world, since
# only `reset` may throw away what such a chain holds. `reset` keeps the anvil that answers running, whoever started it:
# anvil_reset empties it and anvil_loadState gives it the world, sent over a WebSocket because the world's state is
# larger than anvil takes in one HTTP request. It refuses one chain, the running USD Prime devnet's, whose history is
# kept. Either way the chain then holds the world, a freshly deployed, empty USD Prime Vault (at the same address on
# every build from the same world) and test coins for each of anvil's accounts, and its earlier history is gone, so
# whatever read the chain from its start (the site, an indexer) needs a restart. `fund` gives out those coins alone, on
# any chain holding the world, such as the USD Prime devnet's: the basket's, and the listed USD Prime Vault's USDC. An
# account that already holds a coin keeps what it has. `up`, `reset` and `fund` stop with an error when a transaction
# giving out a coin fails; `fund` then gives out what is missing, which a second `up`, finding the chain ready, does not.
#
# USD_PRIME_CONTRACTS_DIR is a dfi-vaults checkout (default ../dfi-vaults beside this repository) and DIVERSIFI_WORLD_DIR
# the saved world (default ../.devnet/usd-prime/world beside this repository), as for scripts/usd-prime-e2e-chain.sh.
# The deploy writes the vault list to USD_PRIME_MISC_VAULTS_PATH (default deployments/misc-vaults.json in that checkout,
# where dfi-vaults' script puts it for this port), replacing its earlier usd-prime entry. The served app reads that list
# as VITE_LOCAL_VAULTS and the world's deployment.json and deployment.unleveraged.json as VITE_LOCAL_DEPLOYMENT and
# VITE_LOCAL_EXTRA_FUND_RECORDS (docs/reference/devnet.md, "Serving a devnet to other devices").
#
# Plain version: this puts DFiUSD and the USD Prime Vault on the test blockchain that the shared test website reads, by
# loading a saved copy of DiversiFi's contracts, adding the vault and giving every test account some test coins. `reset`
# wipes that test blockchain first; `fund` only gives out the test coins.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RPC_URL="${DEVNET_CHAIN_RPC:-http://127.0.0.1:8555}"
PORT="${RPC_URL##*:}"
CONTRACTS_DIR="$(cd "${USD_PRIME_CONTRACTS_DIR:-$REPO_ROOT/../dfi-vaults}" 2>/dev/null && pwd || true)"
WORLD_DIR="$(realpath -m "${DIVERSIFI_WORLD_DIR:-$REPO_ROOT/../.devnet/usd-prime/world}")"
VAULT_LIST="$(realpath -m "${USD_PRIME_MISC_VAULTS_PATH:-$CONTRACTS_DIR/deployments/misc-vaults.json}")"

log() { printf '\033[1;35m[devnet-chain]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[devnet-chain] error:\033[0m %s\n' "$*" >&2; exit 1; }

case "$PORT" in
  8546) die "port 8546 is the shared fuzz devnet; set DEVNET_CHAIN_RPC to another chain" ;;
  "${E2E_CHAIN_PORT:-8591}") die "port $PORT is the browser tests' chain (scripts/usd-prime-e2e-chain.sh); set DEVNET_CHAIN_RPC to another chain" ;;
esac

chain_answers() { cast chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; }
has_code() { [ "$(cast code --rpc-url "$RPC_URL" "$1" 2>/dev/null || echo 0x)" != "0x" ]; }
world_reserve_manager() { jq -r '.contracts.reserveManager' "$WORLD_DIR/deployment.json"; }
holds_world() { has_code "$(world_reserve_manager)"; }
listed_usd_prime() { [ -f "$VAULT_LIST" ] && jq -r '[.vaults[] | select(.kind == "usd-prime") | .address][0] // empty' "$VAULT_LIST"; }
holds_usd_prime() {
  local vault
  vault="$(listed_usd_prime)" && [ -n "$vault" ] && has_code "$vault"
}

need_inputs() {
  [ -n "$CONTRACTS_DIR" ] && [ -f "$CONTRACTS_DIR/script/usd-prime-devnet.sh" ] ||
    die "no dfi-vaults checkout with script/usd-prime-devnet.sh at ${USD_PRIME_CONTRACTS_DIR:-$REPO_ROOT/../dfi-vaults}; set USD_PRIME_CONTRACTS_DIR"
  for world_file in pristine-anvil-state.json deployment.json deployment.unleveraged.json; do
    [ -f "$WORLD_DIR/$world_file" ] || die "no $world_file in $WORLD_DIR; set DIVERSIFI_WORLD_DIR to the saved DiversiFi world"
  done
}

need_devnet() {
  [ "$(cast chain-id --rpc-url "$RPC_URL")" = "31337" ] || die "$RPC_URL is not a local anvil chain (chain id 31337)"
}

start_with_world() {
  local anvil_log="$CONTRACTS_DIR/deployments/anvil-$PORT.log"
  mkdir -p "$CONTRACTS_DIR/deployments"
  # Detached, so the chain outlives this script; the reservation lasts as long as anvil runs. exec replaces the subshell,
  # so nothing is left holding this script's output and a caller reading it through a pipe is not held open by the chain.
  (cd "$CONTRACTS_DIR" &&
    exec nohup machine-resources run -m 1G -c 1 -d "devnet chain with the DiversiFi world (anvil :$PORT)" -- \
      anvil --port "$PORT" --load-state "$WORLD_DIR/pristine-anvil-state.json" --silent >"$anvil_log" 2>&1 </dev/null) &
  for _ in $(seq 1 100); do chain_answers && break; sleep 0.2; done
  chain_answers || die "anvil did not start on $RPC_URL (see $anvil_log)"
  log "started anvil on $RPC_URL with the DiversiFi world (log $anvil_log)"
}

load_world_in_place() {
  need_devnet
  log "emptying the chain on $RPC_URL (anvil_reset)"
  cast rpc --rpc-url "$RPC_URL" anvil_reset >/dev/null
  log "loading the DiversiFi world into it (anvil_loadState)"
  local loaded
  loaded="$({
    printf '["0x'
    gzip -c "$WORLD_DIR/pristine-anvil-state.json" | od -An -v -tx1 | tr -d ' \n'
    printf '"]'
  } | cast rpc --rpc-url "${RPC_URL/#http/ws}" --raw anvil_loadState)"
  [ "$loaded" = "true" ] || die "anvil_loadState answered $loaded"
  # anvil_reset takes the clock back to when this anvil started, so on a chain started a day before, every block from
  # here on would carry a time a day old. A chain `up` starts with the world mines on the wall clock; so does this one.
  cast rpc --rpc-url "$RPC_URL" anvil_setTime "$(date +%s)" >/dev/null
}

deploy_usd_prime() {
  need_devnet
  holds_world || die "the chain on $RPC_URL does not hold the world's reserve manager $(world_reserve_manager) after loading it"

  # A loaded chain whose newest block is ahead of the wall clock would mine its next block back in time.
  local latest_timestamp
  latest_timestamp="$(cast block --rpc-url "$RPC_URL" latest -f timestamp)"
  if [ "$latest_timestamp" -ge "$(date +%s)" ]; then
    cast rpc --rpc-url "$RPC_URL" evm_setNextBlockTimestamp "$((latest_timestamp + 1))" >/dev/null
    cast rpc --rpc-url "$RPC_URL" evm_mine >/dev/null
  fi

  log "building the USD Prime contracts in $CONTRACTS_DIR (tests skipped)"
  (cd "$CONTRACTS_DIR" && machine-resources run --wait 2h -m 8G -c 4 -d "dfi-vaults build for the v1-interface devnet chain (skip test)" -e 10m -- forge build --skip test)
  (cd "$CONTRACTS_DIR" &&
    USD_PRIME_DEVNET_RPC="$RPC_URL" USD_PRIME_MISC_VAULTS_PATH="$VAULT_LIST" \
      machine-resources run --wait 2h -m 6G -c 4 -d "usd-prime deploy for the v1-interface devnet chain" -e 5m -- ./script/usd-prime-devnet.sh)
  holds_usd_prime || die "no USD Prime Vault with code is listed in $VAULT_LIST after the deploy"
  log "the chain on $RPC_URL holds the DiversiFi world (reserve manager $(world_reserve_manager)) and USD Prime ($(listed_usd_prime), listed in $VAULT_LIST)"
  log "restart whatever serves or reads this chain from its start, such as the site and an indexer"
}

# The world gives the basket's coins to anvil's first accounts only, and the USD Prime deploy gives its own test USDC,
# which the app's account total does not count, to its roles only. Without this the accounts the site's wallet names
# first read $0.00, and any account that has deposited all its USDC has none left to try the vault with. mLGCY is the
# world's retired coin, which the reserve no longer takes.
fund_test_accounts() {
  need_devnet
  holds_world || die "the chain on $RPC_URL does not hold the DiversiFi world in $WORLD_DIR, whose coins this gives out"
  local accounts account token decimals held tokens failure receipt
  accounts="$(cast rpc --rpc-url "$RPC_URL" eth_accounts | jq -r '.[]')"
  tokens="$(jq -r '.tokens | del(.mLGCY)[]' "$WORLD_DIR/deployment.json")"
  if holds_usd_prime; then
    tokens="$tokens $(cast call --rpc-url "$RPC_URL" "$(listed_usd_prime)" 'asset()(address)')"
  fi
  for account in $accounts; do
    for token in $tokens; do
      held="$(cast call --rpc-url "$RPC_URL" "$token" 'balanceOf(address)(uint256)' "$account")"
      [ "$held" = "0" ] || continue
      decimals="$(cast call --rpc-url "$RPC_URL" "$token" 'decimals()(uint8)')"
      failure="account $account did not get its test coins of $token (once that is fixed, './scripts/devnet-chain.sh fund' gives out what is missing)"
      receipt="$(cast send --json --rpc-url "$RPC_URL" --unlocked --from "$account" "$token" 'mint(address,uint256)' "$account" \
        "$(cast parse-units 1000000 "$decimals")")" || die "$failure"
      # cast send exits 0 for a transaction that was mined but failed, so the receipt's status decides.
      [ "$(jq -r .status <<<"$receipt")" = "0x1" ] ||
        die "$failure: the transaction failed on chain; cast run --rpc-url $RPC_URL $(jq -r .transactionHash <<<"$receipt") shows why"
    done
  done
  log "each of anvil's accounts holds the test coins (1,000,000 of each it had none of)"
}

# The USD Prime devnet (up.sh beside the saved world) runs its own chain on 8555 and saves it, test positions included,
# where a reset would be saved over them.
refuse_usd_prime_devnet() {
  local anvil_group="$WORLD_DIR/../pids/anvil.pid"
  if [ "$PORT" = 8555 ] && [ -f "$anvil_group" ] && kill -0 "$(cat "$anvil_group")" 2>/dev/null; then
    die "the chain on $RPC_URL is the running USD Prime devnet's ($(realpath "$WORLD_DIR/..")), which keeps its history; set DEVNET_CHAIN_RPC to another chain"
  fi
}

up() {
  need_inputs
  if chain_answers; then
    need_devnet
    if holds_world && holds_usd_prime; then
      log "the chain on $RPC_URL already holds the DiversiFi world and USD Prime ($(listed_usd_prime)); nothing to do"
      return
    fi
    die "the chain on $RPC_URL answers but does not hold the DiversiFi world and USD Prime; './scripts/devnet-chain.sh reset' replaces everything on it"
  fi
  start_with_world
  deploy_usd_prime
  fund_test_accounts
}

reset() {
  need_inputs
  chain_answers || die "no chain answers on $RPC_URL; './scripts/devnet-chain.sh up' starts one"
  refuse_usd_prime_devnet
  load_world_in_place
  deploy_usd_prime
  fund_test_accounts
}

fund() {
  chain_answers || die "no chain answers on $RPC_URL; './scripts/devnet-chain.sh up' starts one"
  fund_test_accounts
}

status() {
  if ! chain_answers; then
    log "no chain on $RPC_URL"
    return
  fi
  log "chain on $RPC_URL answers, chain id $(cast chain-id --rpc-url "$RPC_URL"), block $(cast block-number --rpc-url "$RPC_URL")"
  if [ -f "$WORLD_DIR/deployment.json" ] && holds_world; then
    log "it holds the DiversiFi world (reserve manager $(world_reserve_manager))"
  else
    log "it does not hold the DiversiFi world in $WORLD_DIR"
  fi
  if holds_usd_prime; then log "USD Prime $(listed_usd_prime), listed in $VAULT_LIST"; else log "no USD Prime Vault from $VAULT_LIST on it"; fi
}

case "${1:-}" in
  up) up ;;
  reset) reset ;;
  fund) fund ;;
  status) status ;;
  *) die "usage: $0 up|reset|fund|status" ;;
esac
