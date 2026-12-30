#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then echo "Patchwork needs Node.js 22 or newer: https://nodejs.org"; read -r; exit 1; fi
(sleep 1.5; open "http://127.0.0.1:7705") &
node server/index.js || read -r -p "Press Return to close."
