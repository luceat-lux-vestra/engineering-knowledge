#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)/.quartz-src"
test "$(git rev-parse HEAD)" = "$(git -C .. rev-parse HEAD:.quartz-src)"
git ls-files --error-unmatch package-lock.json >/dev/null
for generated in bun.lock bun.lockb node_modules; do
  if [[ -e "$generated" || -L "$generated" ]]; then
    printf 'Refusing preexisting Quartz install input: %s\n' "$generated" >&2
    exit 1
  fi
done

bun="$(command -v bun)"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/home" "$tmp/stubs"
printf '[install]\nregistry = "https://registry.npmjs.org/"\n' > "$tmp/bunfig.toml"
for executable in node npm npx; do
  cat > "$tmp/stubs/$executable" <<'WRAPPER'
#!/bin/sh
printf '%s\n' "${0##*/}" >> "$QUARTZ_INSTALL_FALLBACK"
exit 97
WRAPPER
  chmod +x "$tmp/stubs/$executable"
done
install() {
  env -i PATH="$tmp/stubs:$PATH" HOME="$tmp/home" CI=true     BUN_INSTALL_CACHE_DIR="${BUN_INSTALL_CACHE_DIR:-$tmp/cache}"     QUARTZ_INSTALL_FALLBACK="$tmp/fallback"     "$bun" install --config="$tmp/bunfig.toml" "$@"
}

# Derive the temporary lock from the dependency authority in the Quartz gitlink.
install --lockfile-only
test -s bun.lock
install --frozen-lockfile
if [[ -s "$tmp/fallback" ]]; then
  echo "Unexpected Node/npm/npx invocation while installing with Bun." >&2
  exit 1
fi
git diff --exit-code HEAD -- package.json package-lock.json
node ../.github/scripts/verify-quartz-install.mjs "$bun" "$tmp/home" "$tmp/bunfig.toml"
