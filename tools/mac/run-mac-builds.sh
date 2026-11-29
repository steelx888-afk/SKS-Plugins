#!/bin/bash
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
export GIT_TERMINAL_PROMPT=0
export ELECTRON_SKIP_BINARY_DOWNLOAD=1
cd -- "$(dirname -- "$0")" || exit 1
[[ "$(scutil --get LocalHostName | tr A-Z a-z)" = mac-mini-c && "$(uname -m)" = arm64 ]] || exit 2
mkdir -p sources logs out
checkout() {
  local repo="$1" target="$2" commit="$3"
  local remote="https://github.com/steelx888-afk/$repo.git"
  if [[ ! -d "$target/.git" ]]; then git -c 'credential.helper=!gh auth git-credential' clone --quiet --no-checkout "$remote" "$target" || return; fi
  [[ "$(git -C "$target" remote get-url origin)" = "$remote" ]] || return 2
  git -C "$target" checkout --quiet --detach "$commit" || return
  [[ "$(git -C "$target" rev-parse HEAD)" = "$commit" ]]
}
checkout SKS-Plugins release-tools a3c2ca99623b373aa0bb3561e2aaf795e6b25cdc || exit 3
npm --prefix release-tools ci --no-audit --no-fund >logs/release-tools.log 2>&1 || exit 4
node -e 'for (const p of require("./release-inputs.json").plugins) console.log([p.id,p.repository,p.commit].join(" "))' > inputs.txt || exit 5
build() {
  local id="$1" repo="$2" commit="$3"
  checkout "$repo" "sources/$repo" "$commit" || return
  if [[ "$id" = spreadx ]]; then
    if git -C "sources/$repo" apply --check "../../spreadx-darwin.patch"; then
      git -C "sources/$repo" apply "../../spreadx-darwin.patch" || return
    elif ! git -C "sources/$repo" apply --check --reverse "../../spreadx-darwin.patch"; then
      return 6
    fi
    [[ -x "$PWD/spreadx-python/bin/python" ]] || python3 -m venv spreadx-python || return
    export SPREADX_BUILD_PYTHON="$PWD/spreadx-python/bin/python"
    "$SPREADX_BUILD_PYTHON" -m pip install --disable-pip-version-check PyInstaller ironcalc openpyxl Pillow || return
  fi
  node build-mac.mjs sources release-tools out arm64 "$id"
}
failed=0
while read -r id repo commit; do
  printf '%s %s starting\n' "$(date -u +%FT%TZ)" "$id"
  if build "$id" "$repo" "$commit" >"logs/$id.log" 2>&1; then
    printf '%s %s passed\n' "$(date -u +%FT%TZ)" "$id"
  else
    failed=1
    printf '%s %s failed\n' "$(date -u +%FT%TZ)" "$id"
    tail -n 10 "logs/$id.log"
  fi
done < inputs.txt
exit "$failed"
