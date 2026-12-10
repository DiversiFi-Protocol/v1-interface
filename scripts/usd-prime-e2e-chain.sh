#!/usr/bin/env bash
# The private chain the browser end-to-end tests run against: a local anvil with the USD Prime Vault deployed by
# dfi-vaults' own scripts, and the app's wiring for it written to .env.e2e.local.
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
  mkdir -p "$STATE_DIR"

  log "building the USD Prime contracts in $CONTRACTS_DIR (tests skipped)"
  (cd "$CONTRACTS_DIR" && machine-resources run -m 8G -c 4 -d "dfi-vaults build for v1-interface e2e (skip test)" -e 10m -- forge build --skip test)

  if chain_answers; then
    die "something already answers on $RPC_URL; stop it (./scripts/usd-prime-e2e-chain.sh down) or set E2E_CHAIN_PORT"
  fi
  # Detached, so the chain outlives this script; the reservation lasts as long as anvil runs.
  nohup machine-resources run -m 1G -c 1 -d "v1-interface e2e chain (anvil :$PORT)" -e 2h -- \
    anvil --port "$PORT" --silent >"$STATE_DIR/anvil.log" 2>&1 </dev/null &
  echo $! >"$PID_FILE"
  for _ in $(seq 1 100); do chain_answers && break; sleep 0.2; done
  chain_answers || die "anvil did not start on $RPC_URL (see $STATE_DIR/anvil.log)"
  log "anvil on $RPC_URL (pid $(cat "$PID_FILE"))"

  local vault_list="$STATE_DIR/vaults.json"
  rm -f "$vault_list"
  (cd "$CONTRACTS_DIR" &&
    USD_PRIME_DEVNET_RPC="$RPC_URL" USD_PRIME_MISC_VAULTS_PATH="$vault_list" \
      machine-resources run -m 6G -c 4 -d "usd-prime deploy for v1-interface e2e" -e 5m -- ./script/usd-prime-devnet.sh)
  cp "$CONTRACTS_DIR/deployments/usd-prime-devnet.json" "$STATE_DIR/usd-prime-record.json"

  {
    echo "# Written by scripts/usd-prime-e2e-chain.sh for the chain on $RPC_URL. Do not commit."
    echo "VITE_LOCAL_RPC_URL=$RPC_URL"
    echo "VITE_LOCAL_VAULTS=$(jq -c . "$vault_list")"
    echo "E2E_USD_PRIME_RECORD=$STATE_DIR/usd-prime-record.json"
  } >"$WIRING"
  log "wrote $WIRING"
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  status) status ;;
  *) die "usage: $0 up|down|status" ;;
esac
