#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Node.js が必要です。https://nodejs.org/ で LTS 版をインストールしてください。'
  exit 1
fi
exec node serve.mjs --open
