#!/usr/bin/env bash
# Diagnostic-only followup. Never run production or compare output builds here.
set -euo pipefail
parent=0641a696c4c70c9730fc234220c543f881bfe7bc
reviewed=c997a9bea04de2ece06f856b6548a55f9491f4f1
base=c0f553f893cfd76f3c0bbe8ba0da91588844e216
quartz=ec55051880c91264d6fa1627448aee2d827b83e8
lock_sha=ce4a5f747b53589b6f18497f426d2bd1cebfcf63196b84b65267e5d4b79c61be
repo=luceat-lux-vestra/engineering-knowledge
branch=refs/heads/exp/30-npm-bun-all-anomaly-diagnostic

guard() {
  test "${GITHUB_ACTIONS:-}" = true
  test "${GITHUB_REPOSITORY:-}" = "$repo"
  test "${GITHUB_EVENT_NAME:-}" = push
  test "${GITHUB_REF:-}" = "$branch"
  test "${GITHUB_RUN_ATTEMPT:-}" = 1
  # The attempted signed branch creation never triggered CI: this exact
  # existing-branch update is the sole eligible push.
  jq -e --arg before "$parent" --arg after "$GITHUB_SHA" \
    '.created == false and .deleted == false and .before == $before and .after == $after' "$GITHUB_EVENT_PATH" >/dev/null
  test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
  test "$(git rev-list --parents -n 1 HEAD)" = "$GITHUB_SHA $parent"
  test "$(git rev-list --parents -n 1 "$parent")" = "$parent $reviewed"
  test "$(git rev-parse "$parent^{tree}")" = b9de640166ba8cec73246c436e0ddc54013bfbdb
  test "$(git rev-list --parents -n 1 "$reviewed")" = "$reviewed $base"
  test "$(git rev-parse "$reviewed^{tree}")" = d1cfa282103c4e2c1dee591a356e4215cb96caa2
  test "$(git rev-parse "$base:.quartz-src")" = "$quartz"
  git diff --check "$parent" HEAD
  trigger_update="$(printf 'M\t%s\n' \
    .github/experiments/ek30-diagnostic/run.sh \
    .github/workflows/ek30-graph-diagnostic.yml)"
  test "$(git diff --name-status --no-renames "$parent" HEAD)" = "$trigger_update"
  # All diagnostic implementation files remain the reviewed eight additions
  # relative to the immutable first experiment; this update can only modify
  # its own runner guard and workflow trigger.
  expected="$(printf 'A\t%s\n' \
    .github/experiments/ek30-diagnostic/cache-receipt-test.py \
    .github/experiments/ek30-diagnostic/cache-receipt.py \
    .github/experiments/ek30-diagnostic/graph.mjs \
    .github/experiments/ek30-diagnostic/graph.test.mjs \
    .github/experiments/ek30-diagnostic/probe.mjs \
    .github/experiments/ek30-diagnostic/probe.test.mjs \
    .github/experiments/ek30-diagnostic/run.sh \
    .github/workflows/ek30-graph-diagnostic.yml)"
  test "$(git diff --name-status --no-renames "$reviewed" HEAD)" = "$expected"
  test -z "$(git status --porcelain --untracked-files=all)"
  echo 'SOURCE_AND_ONE_SHOT_DIAGNOSTIC_GUARD=PASS'
}
mode="${1:-}"
guard
if [[ "$mode" == guard ]]; then exit 0; fi
test "$mode" = diagnose
test "$(node --version)" = v26.15.1
test "$(npm --version)" = 11.21.3
test "$(bun --version)" = 1.3.14
test "$(bun --revision)" = 1.3.14+0d9b296af
test "$(uname -s)" = Linux
test "$(uname -m)" = x86_64
repo_root="$(git rev-parse --show-toplevel)"
proof="$repo_root/.github/experiments/ek30/compare.mjs"
diag="$repo_root/.github/experiments/ek30-diagnostic"
node --test "$repo_root/.github/experiments/ek30/compare.test.mjs" "$diag/graph.test.mjs" "$diag/probe.test.mjs"
PYTHONDONTWRITEBYTECODE=1 python3 "$diag/cache-receipt-test.py"

# Fetch only the source already pinned in the approved parent.
git -c protocol.file.allow=never submodule update --init -- .quartz-src
test "$(git -C .quartz-src rev-parse HEAD)" = "$quartz"
test -z "$(git -C .quartz-src ls-files --stage | awk '$1=="160000" {print}')"
verify_quartz() {
  test "$(git -C "$1" rev-parse HEAD)" = "$quartz" || return 1
  test "$(git -C "$1" rev-parse HEAD:package-lock.json)" = 8acec65602ece4e9e1b7f0b57962828bbe5267df || return 1
  test "$(git -C "$1" rev-parse HEAD:package.json)" = aceadf1099ad0d144945ff008412c5df62d33454 || return 1
  test "$(git -C "$1" rev-parse HEAD:.npmrc)" = d5831dd5188814e064c8245b2eab9a5635826522 || return 1
  test "$(sha256sum "$1/package-lock.json" | cut -d ' ' -f 1)" = "$lock_sha" || return 1
  git -C "$1" diff --exit-code HEAD
}
verify_quartz "$repo_root/.quartz-src"

scratch="$(mktemp -d "$RUNNER_TEMP/ek30-proof.XXXXXX")"
cleanup() {
  for arm in npm bun; do
    if [[ -d "$scratch/$arm" ]]; then
      git -C "$repo_root" worktree remove --force "$scratch/$arm" >/dev/null 2>&1 || true
    fi
  done
  rm -rf -- "$scratch"
}
trap cleanup EXIT
for arm in npm bun; do
  git worktree add --detach "$scratch/$arm" "$base"
  test "$(git -C "$scratch/$arm" rev-parse HEAD)" = "$base"
  # Separate source checkouts, no network clone and no shared install tree.
  git clone --no-hardlinks --no-checkout "$repo_root/.quartz-src" "$scratch/$arm/.quartz-src"
  git -C "$scratch/$arm/.quartz-src" checkout --detach "$quartz"
  verify_quartz "$scratch/$arm/.quartz-src"
  for generated in node_modules bun.lock bun.lockb; do
    test ! -e "$scratch/$arm/.quartz-src/$generated"
    test ! -L "$scratch/$arm/.quartz-src/$generated"
  done
  mkdir "$scratch/$arm-home" "$scratch/$arm-npm-cache" "$scratch/$arm-bun-cache"
  touch "$scratch/$arm-home/user.npmrc" "$scratch/$arm-home/global.npmrc"
done

isolated() {
  local arm="$1"; shift
  env -i PATH="$PATH" HOME="$scratch/$arm-home" CI=true TZ=UTC LC_ALL=C.UTF-8 \
    npm_config_userconfig="$scratch/$arm-home/user.npmrc" \
    npm_config_globalconfig="$scratch/$arm-home/global.npmrc" \
    npm_config_registry=https://registry.npmjs.org/ \
    npm_config_cache="$scratch/$arm-npm-cache" \
    BUN_INSTALL_CACHE_DIR="$scratch/$arm-bun-cache" "$@"
}
timed() {
  local label="$1"; shift
  local start end
  start="$(date +%s%N)"
  "$@" || return $?
  end="$(date +%s%N)"
  echo "$label elapsed milliseconds=$(( (end-start)/1000000 ))"
}
npm_install() (
  cd "$scratch/npm/.quartz-src" || exit 1
  test "$(isolated npm npm config get engine-strict)" = true || exit 1
  test "$(isolated npm npm config get legacy-peer-deps)" = true || exit 1
  test "$(isolated npm npm config get registry)" = https://registry.npmjs.org/ || exit 1
  test "$(isolated npm npm config get audit)" = true || exit 1
  timed npm_ci_including_audit isolated npm npm ci
)
bun_install() (
  cd "$scratch/bun" || exit 1
  # The original production candidate is intentionally untouched, including
  # its migration, frozen install, fallback guard and informational audit.
  timed bun_install_including_audit isolated bun bash .github/scripts/install-quartz.sh
)
npm_rc=0; bun_rc=0; npm_source_rc=0; bun_source_rc=0
npm_install || npm_rc=$?
verify_quartz "$scratch/npm/.quartz-src" || npm_source_rc=$?
bun_install || bun_rc=$?
verify_quartz "$scratch/bun/.quartz-src" || bun_source_rc=$?
printf 'INSTALL_OUTCOMES npm_exit=%s bun_exit=%s npm_source_exit=%s bun_source_exit=%s\n' "$npm_rc" "$bun_rc" "$npm_source_rc" "$bun_source_rc"
if [[ "$npm_rc" != 0 || "$bun_rc" != 0 || "$npm_source_rc" != 0 || "$bun_source_rc" != 0 ]]; then
  echo 'DIAGNOSTIC_BLOCKED_INSTALL_OR_SOURCE_FAILURE: no graph, no native probe or output builds'
  exit 1
fi
# Preserve original strict reference verdict. Never reinterpret it as a pass.
strict_rc=0
isolated npm node "$proof" compare "$scratch/npm/.quartz-src" "$scratch/bun/.quartz-src" || strict_rc=$?
echo "ORIGINAL_STRICT_REFERENCE_EXIT=$strict_rc"
# The independent Bun lock identity/SRI check must also report when strict
# baseline stops early. No lock rewrite and no production conclusion.
lock_rc=0
isolated bun bun -e 'console.log(JSON.stringify(Bun.JSONC.parse(await Bun.file(process.argv[1]).text())))' -- "$scratch/bun/.quartz-src/bun.lock" >"$scratch/bun-lock.json" || lock_rc=$?
if [[ "$lock_rc" == 0 ]]; then
  isolated npm node --input-type=module -e 'import {readFileSync} from "node:fs";import {pathToFileURL} from "node:url";const [proof,root,lock]=process.argv.slice(1);const m=await import(pathToFileURL(proof));console.log(JSON.stringify(m.assertBunLock(m.readNpmLock(root),JSON.parse(readFileSync(lock,"utf8")))));' "$proof" "$scratch/npm/.quartz-src" "$scratch/bun-lock.json" || lock_rc=$?
fi
echo "INDEPENDENT_BUN_LOCK_EXIT=$lock_rc"
graph_rc=0
isolated npm node "$diag/graph.mjs" "$scratch/npm/.quartz-src" "$scratch/bun/.quartz-src" "$scratch/graph.json" || graph_rc=$?
echo "DIAGNOSTIC_GRAPH_EXIT=$graph_rc"
cache_rc=0
# The npm arm's existing isolated integrity store ONLY; no registry fallback,
# npm cache add, archive extraction or native execution in metadata attestation.
env -i PATH="$PATH" HOME="$scratch/npm-home" TZ=UTC LC_ALL=C.UTF-8 PYTHONDONTWRITEBYTECODE=1 \
  python3 "$diag/cache-receipt.py" "$scratch/npm-npm-cache" "$scratch/npm/.quartz-src/package-lock.json" "$scratch/receipt.json" || cache_rc=$?
echo "DIAGNOSTIC_CACHE_EXIT=$cache_rc"
mkdir "$scratch/probes"
probe_errors=0
for arm in npm bun; do
  for unit in 'simple-git cjs' 'sharp cjs' 'sharp esm' 'typst cjs' 'parcel cjs' 'lightning cjs' 'lightning esm'; do
    read -r family entry <<< "$unit"
    if [[ "$graph_rc" != 0 || "$cache_rc" != 0 ]]; then
      printf 'PROBE_BLOCKED arm=%s family=%s entry=%s reason=INPUT_RECEIPT_UNAVAILABLE\n' "$arm" "$family" "$entry"
      probe_errors=$((probe_errors+1));continue
    fi
    rc=0
    timeout --signal=TERM --kill-after=2s 15s env -i PATH="$PATH" HOME="$scratch/$arm-home" TMPDIR="$scratch/probes" CI=true TZ=UTC LC_ALL=C.UTF-8 \
      node "$diag/probe.mjs" "$family" "$entry" "$scratch/$arm/.quartz-src" "$arm" "$scratch/graph.json" "$scratch/receipt.json" || rc=$?
    if [[ "$rc" != 0 ]]; then
      printf 'PROBE_BLOCKED_OR_FAILED arm=%s family=%s entry=%s exit=%s\n' "$arm" "$family" "$entry" "$rc"
      probe_errors=$((probe_errors+1))
    fi
  done
done
printf 'DIAGNOSTIC_COMPLETED original_strict_exit=%s lock_exit=%s graph_exit=%s cache_exit=%s blocked_probe_count=%s projection_approved=false outputs_built=false\n' "$strict_rc" "$lock_rc" "$graph_rc" "$cache_rc" "$probe_errors"
# This experiment supplies observations only. Never produce a promotion signal.
verify_quartz "$scratch/npm/.quartz-src"; verify_quartz "$scratch/bun/.quartz-src"
trap - EXIT
cleanup
exit 1
