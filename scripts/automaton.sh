#!/bin/sh
# Automaton Venice Edition — Quick Installer
# Usage: curl -fsSL <repo-raw-url>/scripts/automaton.sh | sh
set -e

REPO_URL="${AUTOMATON_REPO:-https://github.com/user/automaton-venice.git}"
INSTALL_DIR="${AUTOMATON_DIR:-/opt/automaton-venice}"

echo "[*] Cloning Automaton Venice Edition..."
git clone "$REPO_URL" "$INSTALL_DIR"
cd "$INSTALL_DIR"

echo "[*] Installing dependencies..."
npm install && npm run build

echo "[*] Starting setup wizard..."
exec node dist/index.js --setup
