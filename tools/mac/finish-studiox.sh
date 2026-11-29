#!/bin/bash
set -euo pipefail
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export ELECTRON_SKIP_BINARY_DOWNLOAD=1
cd -- "$(dirname -- "$0")"
git -C sources/StudioX -c 'credential.helper=!gh auth git-credential' fetch origin fix/mac-plugin-build-20261129
git -C sources/StudioX checkout --detach 2f79c1df3ee08ea78ef58670b45b227b3154df1d
node build-mac.mjs sources release-tools out arm64 studiox >logs/studiox.log 2>&1
SKS_VERIFY_ONLY=studiox node verify-native.mjs >logs/verification-studiox.log 2>&1
node finalize-mac.mjs >logs/finalization.log 2>&1
