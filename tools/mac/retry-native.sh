#!/bin/bash
set -euo pipefail
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export ELECTRON_SKIP_BINARY_DOWNLOAD=1
cd -- "$(dirname -- "$0")"
[[ "$(scutil --get LocalHostName | tr A-Z a-z)" = mac-mini-c && "$(uname -m)" = arm64 ]]
# Only the failed candidate's isolated smoke process, never an installed app.
pkill -9 -f '^/Users/steelx88/Library/Caches/sks-mac-build-1129/tools/mac/out/studiox-ALN2mu/StudioX-darwin-arm64/StudioX.app/Contents/MacOS/StudioX --user-data-dir=' || true
python3 -m venv build-python-tools
build-python-tools/bin/python -m pip install --disable-pip-version-check uv
export UV_PYTHON_INSTALL_DIR="$PWD/python-runtimes"
export UV_PYTHON_BIN_DIR="$PWD/python-bin"
export UV_CACHE_DIR="$PWD/uv-cache"
build-python-tools/bin/uv venv --python 3.13 spreadx-python313
export SPREADX_BUILD_PYTHON="$PWD/spreadx-python313/bin/python"
build-python-tools/bin/uv pip install --python "$SPREADX_BUILD_PYTHON" 'ironcalc==0.9.1' 'openpyxl==3.1.5' 'Pillow==11.3.0' 'PyInstaller==6.22.3'
"$SPREADX_BUILD_PYTHON" -c 'import ironcalc; assert hasattr(ironcalc,"UserModel")'
for id in spreadx studiox; do
  echo "$(date -u +%FT%TZ) $id retry starting" >>build-run.log
  if node build-mac.mjs sources release-tools out arm64 "$id" >"logs/$id.log" 2>&1; then
    echo "$(date -u +%FT%TZ) $id retry passed" >>build-run.log
  else
    echo "$(date -u +%FT%TZ) $id retry failed" >>build-run.log
  fi
done
