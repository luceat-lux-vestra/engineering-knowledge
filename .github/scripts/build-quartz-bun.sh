#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
tripwire="$(mktemp -d)"
cleanup() {
  local status=$?
  if [[ -s "$QUARTZ_NODE_TRIPWIRE_LOG" ]]; then
    printf 'Unexpected Node/npm/npx subprocess in the Bun build:\n' >&2
    cat "$QUARTZ_NODE_TRIPWIRE_LOG" >&2
    status=1
  fi
  rm -rf -- "$tripwire"
  exit "$status"
}
export QUARTZ_NODE_TRIPWIRE_LOG="$tripwire/calls"
trap cleanup EXIT
for executable in node npm npx; do
  cat > "$tripwire/$executable" <<'WRAPPER'
#!/bin/sh
printf '%s\n' "${0##*/}" >> "$QUARTZ_NODE_TRIPWIRE_LOG"
exit 97
WRAPPER
  chmod +x "$tripwire/$executable"
done
export PATH="$tripwire:$PATH"

(
  cd .quartz-src
  test ! -e bun.lock && test ! -e bun.lockb
  # Import the npm dependency snapshot from this exact Quartz gitlink. No npm
  # command is executed and there is no independently drifting checked-in lock.
  bun install --lockfile-only
  bun install --frozen-lockfile
)
(cd .github/scripts && bun test ./project-knowledge.test.mjs)
bun .github/scripts/project-knowledge.mjs
cp site/quartz.config.yaml .quartz-src/quartz.config.yaml
(
  cd .quartz-src
  bun - <<'JS'
import { existsSync, readFileSync } from "node:fs";
import { parse } from "yaml";

const config = parse(readFileSync("quartz.config.yaml", "utf8"));
const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
if (config.extends || !Array.isArray(config.plugins) || !config.plugins.length ||
    existsSync("quartz.lock.json") || config.plugins.some(({ source }) =>
      typeof source !== "string" || !/^@quartz-community\/[a-z0-9-]+$/.test(source) ||
      !Object.hasOwn(dependencies, source) ||
      !existsSync(`node_modules/${source}/package.json`))) {
  throw new Error("The Bun-only Quartz build requires every configured plugin in the locked host dependency tree.");
}
JS
  bun quartz/bootstrap-cli.mjs plugin install --from-config
  bun quartz/bootstrap-cli.mjs build
)
bun .github/scripts/project-knowledge.mjs --polish-titles
