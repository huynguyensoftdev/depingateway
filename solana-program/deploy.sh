#!/bin/bash
# DePIN Gateway - Solana Program Deployment Script
# Requirements: Solana CLI 2.1+ with platform-tools v1.43+
#
# Usage:
#   ./deploy.sh [network]
#   network: devnet | mainnet-beta (default: devnet)

set -euo pipefail

NETWORK="${1:-devnet}"
PROGRAM_DIR="$(cd "$(dirname "$0")/revenue-split" && pwd)"

echo "=== DePIN Gateway: Deploying Revenue Split Program ==="
echo "Network: $NETWORK"

# Build the program
cd "$PROGRAM_DIR"
echo ""
echo ">>> Building Solana SBF program..."
cargo build-sbf --arch sbfv2 --out-dir "$PROGRAM_DIR/target/deploy"

PROGRAM_SO="$PROGRAM_DIR/target/deploy/revenue_split.so"
if [ ! -f "$PROGRAM_SO" ]; then
    echo "ERROR: Build failed — $PROGRAM_SO not found"
    exit 1
fi

# Set Solana network
solana config set --url "$NETWORK"

# Deploy
echo ""
echo ">>> Deploying program to $NETWORK..."
DEPLOY_OUTPUT=$(solana program deploy "$PROGRAM_SO" 2>&1)
echo "$DEPLOY_OUTPUT"

# Extract program ID from deploy output
PROGRAM_ID=$(echo "$DEPLOY_OUTPUT" | grep -oE 'Program Id: [A-Za-z0-9]{32,}' | awk '{print $3}')
if [ -z "$PROGRAM_ID" ]; then
    echo "WARNING: Could not extract program ID from output."
    echo "Check 'solana program show --programs' for the deployed program."
else
    echo ""
    echo "=== Success! ==="
    echo "Program ID: $PROGRAM_ID"
    echo ""
    echo "Add to your .env:"
    echo "REVENUE_PROGRAM_ID=$PROGRAM_ID"
fi
