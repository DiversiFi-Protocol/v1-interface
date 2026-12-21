#!/usr/bin/env bash
# The private chain the browser end-to-end tests run against: a local anvil holding a saved DiversiFi world (DFiUSD,
# its reserve and savings funds) with the USD Prime Vault deployed on it by dfi-vaults' own scripts, and the app's
# wiring for it written to .env.e2e.local.
#
#   ./scripts/usd-prime-e2e-chain.sh up       # build the contracts, start anvil, deploy USD Prime, write the wiring
#   ./scripts/usd-prime-e2e-chain.sh down     # stop the chain this script started
#   ./scripts/usd-prime-e2e-chain.sh status
#
# USD_PRIME_CONTRACTS_DIR is a dfi-vaults checkout (default ../dfi-vaults beside this repository). Nothing in it is
# edited: `forge build --skip test` builds only the sources and scripts the deploy needs, and dfi-vaults'
# script/usd-prime-devnet.sh deploys through script/DeployUsdPrime.s.sol and opens deposits as the operator, writing
# its build output and deployment record inside that checkout as it always does. E2E_CHAIN_PORT (default 8591) is the
# chain's port, never the shared devnet's 8546 or dfi-vaults' devnet 8555. Every heavy command runs through
# machine-resources.
#
# DIVERSIFI_WORLD_DIR holds the saved world: pristine-anvil-state.json, which anvil loads (and never writes), and its
# deployment records deployment.json and deployment.unleveraged.json (default ../.devnet/usd-prime/world beside this
# repository). Only the tests of the DFiUSD section build the app with those records.
#
# Accounts are anvil's default mnemonic, in the roles dfi-vaults' devnet gives them: #1 the operator, #5 a whitelisted
# depositor and #7 a screened depositor, each minted mock USDC by the deploy.
#
# Plain version: this starts a test blockchain on this computer, puts the USD Prime Vault on it, and tells the app
# where it is, so the browser tests can use the real contracts.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$REPO_ROOT/.e2e"
PORT="${E2E_CHAIN_PORT:-8591}"
RPC_URL="http://127.0.0.1:$PORT"
CONTRACTS_DIR="$(cd "${USD_PRIME_CONTRACTS_DIR:-$REPO_ROOT/../dfi-vaults}" 2>/dev/null && pwd || true)"
WIRING="$REPO_ROOT/.env.e2e.local"
WORLD_DIR="${DIVERSIFI_WORLD_DIR:-$REPO_ROOT/../.devnet/usd-prime/world}"
PID_FILE="$STATE_DIR/anvil.pid"

log() { printf '\033[1;35m[usd-prime-e2e-chain]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[usd-prime-e2e-chain] error:\033[0m %s\n' "$*" >&2; exit 1; }

case "$PORT" in 8546 | 8555) die "port $PORT belongs to a shared devnet; pick another E2E_CHAIN_PORT" ;; esac

chain_answers() { cast chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; }

down() {
  if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    kill "$(cat "$PID_FILE")"
    log "stopped the chain on :$PORT (pid $(cat "$PID_FILE"))"
  else
    log "no chain of this script's is running"
  fi
  rm -f "$PID_FILE"
}

status() {
  if chain_answers; then log "chain on $RPC_URL answers, block $(cast block-number --rpc-url "$RPC_URL")"; else log "no chain on $RPC_URL"; fi
  [ -f "$WIRING" ] && log "wiring: $WIRING" || log "no wiring written yet"
}

up() {
  [ -n "$CONTRACTS_DIR" ] && [ -f "$CONTRACTS_DIR/script/usd-prime-devnet.sh" ] ||
    die "no dfi-vaults checkout with script/usd-prime-devnet.sh at ${USD_PRIME_CONTRACTS_DIR:-$REPO_ROOT/../dfi-vaults}; set USD_PRIME_CONTRACTS_DIR"
  for world_file in pristine-anvil-state.json deployment.json deployment.unleveraged.json; do
    [ -f "$WORLD_DIR/$world_file" ] || die "no $world_file in $WORLD_DIR; set DIVERSIFI_WORLD_DIR to the saved DiversiFi world"
  done
  mkdir -p "$STATE_DIR"

  log "building the USD Prime contracts in $CONTRACTS_DIR (tests skipped)"
  (cd "$CONTRACTS_DIR" && machine-resources run --wait 2h -m 8G -c 4 -d "dfi-vaults build for v1-interface e2e (skip test)" -e 10m -- forge build --skip test)

  if chain_answers; then
    die "something already answers on $RPC_URL; stop it (./scripts/usd-prime-e2e-chain.sh down) or set E2E_CHAIN_PORT"
  fi
  # Detached, so the chain outlives this script; the reservation lasts as long as anvil runs.
  nohup machine-resources run -m 1G -c 1 -d "v1-interface e2e chain (anvil :$PORT)" -e 2h -- \
    anvil --port "$PORT" --load-state "$WORLD_DIR/pristine-anvil-state.json" --silent >"$STATE_DIR/anvil.log" 2>&1 </dev/null &
  echo $! >"$PID_FILE"
  for _ in $(seq 1 100); do chain_answers && break; sleep 0.2; done
  chain_answers || die "anvil did not start on $RPC_URL (see $STATE_DIR/anvil.log)"
  log "anvil on $RPC_URL (pid $(cat "$PID_FILE")), holding the DiversiFi world"

  # A loaded chain whose newest block is ahead of the wall clock would mine its next block back in time.
  local latest_timestamp
  latest_timestamp="$(cast block --rpc-url "$RPC_URL" latest -f timestamp)"
  if [ "$latest_timestamp" -ge "$(date +%s)" ]; then
    cast rpc --rpc-url "$RPC_URL" evm_setNextBlockTimestamp "$((latest_timestamp + 1))" >/dev/null
    cast rpc --rpc-url "$RPC_URL" evm_mine >/dev/null
  fi

  # Where an indexer's history of the vault starts: the last block before its deploy.
  local start_block
  start_block="$(cast block-number --rpc-url "$RPC_URL")"

  local vault_list="$STATE_DIR/vaults.json"
  rm -f "$vault_list"
  (cd "$CONTRACTS_DIR" &&
    USD_PRIME_DEVNET_RPC="$RPC_URL" USD_PRIME_MISC_VAULTS_PATH="$vault_list" \
      machine-resources run --wait 2h -m 6G -c 4 -d "usd-prime deploy for v1-interface e2e" -e 5m -- ./script/usd-prime-devnet.sh)
  cp "$CONTRACTS_DIR/deployments/usd-prime-devnet.json" "$STATE_DIR/usd-prime-record.json"

  {
    echo "# Written by scripts/usd-prime-e2e-chain.sh for the chain on $RPC_URL. Do not commit."
    echo "VITE_LOCAL_RPC_URL=$RPC_URL"
    echo "VITE_LOCAL_VAULTS=$(jq -c . "$vault_list")"
    echo "E2E_USD_PRIME_RECORD=$STATE_DIR/usd-prime-record.json"
    echo "E2E_USD_PRIME_START_BLOCK=$start_block"
    echo "E2E_DIVERSIFI_WORLD_DIR=$(cd "$WORLD_DIR" && pwd)"
    echo "E2E_DIVERSIFI_DEPLOYMENT=$(jq -c . "$WORLD_DIR/deployment.json")"
    echo "E2E_DIVERSIFI_EXTRA_FUNDS=$(jq -sc . "$WORLD_DIR/deployment.unleveraged.json")"
  } >"$WIRING"
  log "wrote $WIRING"
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  status) status ;;
  *) die "usage: $0 up|down|status" ;;
esac
