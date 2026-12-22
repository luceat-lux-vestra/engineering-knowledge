#!/usr/bin/env bash
set -euo pipefail

base=c0f553f893cfd76f3c0bbe8ba0da91588844e216
quartz=ec55051880c91264d6fa1627448aee2d827b83e8
lock_sha=ce4a5f747b53589b6f18497f426d2bd1cebfcf63196b84b65267e5d4b79c61be
repo=luceat-lux-vestra/engineering-knowledge
branch=refs/heads/exp/30-npm-bun-graph-proof

guard() {
  test "${GITHUB_ACTIONS:-}" = true
  test "${GITHUB_REPOSITORY:-}" = "$repo"
  test "${GITHUB_EVENT_NAME:-}" = push
  test "${GITHUB_REF:-}" = "$branch"
  test "${GITHUB_RUN_ATTEMPT:-}" = 1
  jq -e '.created == true and .deleted == false and
    .before == "0000000000000000000000000000000000000000"' "$GITHUB_EVENT_PATH" >/dev/null
  test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
  test "$(git rev-list --parents -n 1 HEAD)" = "$GITHUB_SHA $base"
  git diff --check "$base" HEAD
  # An isolated single research commit, with no staged production source
  # changes. The workflow intentionally cannot run on a PR or main.
  expected="$(printf 'A\t%s\n' \
    .github/experiments/ek30/compare.mjs \
    .github/experiments/ek30/compare.test.mjs \
    .github/experiments/ek30/run.sh \
    .github/workflows/ek30-graph-proof.yml)"
  test "$(git diff --name-status --no-renames "$base" HEAD)" = "$expected"
  test "$(git rev-parse "$base:.quartz-src")" = "$quartz"
  test -z "$(git status --porcelain --untracked-files=all)"
  echo "SOURCE_AND_ONE_SHOT_GUARD=PASS"
}

mode="${1:-}"
guard
if [[ "$mode" == guard ]]; then exit 0; fi
test "$mode" = prove
test "$(node --version)" = v26.15.1
test "$(npm --version)" = 11.21.3
test "$(bun --version)" = 1.3.14
test "$(bun --revision)" = 1.3.14+0d9b296af
test "$(uname -s)" = Linux
test "$(uname -m)" = x86_64
repo_root="$(git rev-parse --show-toplevel)"
proof="$repo_root/.github/experiments/ek30/compare.mjs"
node --test "$repo_root/.github/experiments/ek30/compare.test.mjs"

# Fetch only the source already pinned in the approved parent.
git -c protocol.file.allow=never submodule update --init -- .quartz-src
test "$(git -C .quartz-src rev-parse HEAD)" = "$quartz"
test -z "$(git -C .quartz-src ls-files --stage | awk '$1=="160000" {print}')"
verify_quartz() {
  test "$(git -C "$1" rev-parse HEAD)" = "$quartz"
  test "$(git -C "$1" rev-parse HEAD:package-lock.json)" = 8acec65602ece4e9e1b7f0b57962828bbe5267df
  test "$(git -C "$1" rev-parse HEAD:package.json)" = aceadf1099ad0d144945ff008412c5df62d33454
  test "$(git -C "$1" rev-parse HEAD:.npmrc)" = d5831dd5188814e064c8245b2eab9a5635826522
  test "$(sha256sum "$1/package-lock.json" | cut -d ' ' -f 1)" = "$lock_sha"
  git -C "$1" diff --exit-code HEAD -- package.json package-lock.json .npmrc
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
  "$@"
  end="$(date +%s%N)"
  echo "$label elapsed milliseconds=$(( (end-start)/1000000 ))"
}
npm_install() (
  cd "$scratch/npm/.quartz-src"
  test "$(isolated npm npm config get engine-strict)" = true
  test "$(isolated npm npm config get legacy-peer-deps)" = true
  test "$(isolated npm npm config get registry)" = https://registry.npmjs.org/
  test "$(isolated npm npm config get audit)" = true
  timed npm_ci_including_audit isolated npm npm ci
)
bun_install() (
  cd "$scratch/bun"
  # The original production candidate is intentionally untouched, including
  # its migration, frozen install, fallback guard and informational audit.
  timed bun_install_including_audit isolated bun bash .github/scripts/install-quartz.sh
)
npm_install
verify_quartz "$scratch/npm/.quartz-src"
bun_install
verify_quartz "$scratch/bun/.quartz-src"
# Use exact pinned npm lock as authority; actual packages in both arms must
# resolve every reachable edge to the same identity and lock SRI.
env -i PATH="$PATH" HOME="$scratch/npm-home" CI=true TZ=UTC LC_ALL=C.UTF-8 \
  node "$proof" compare "$scratch/npm/.quartz-src" "$scratch/bun/.quartz-src"

build() (
  local arm="$1"
  cd "$scratch/$arm"
  isolated "$arm" node --test .github/scripts/project-knowledge.test.mjs \
    .github/scripts/verify-quartz-install.test.mjs .github/scripts/run-quartz.test.mjs \
    .github/scripts/install-quartz.test.mjs
  isolated "$arm" node .github/scripts/project-knowledge.mjs
  cp site/quartz.config.yaml .quartz-src/quartz.config.yaml
  (
    cd .quartz-src
    isolated "$arm" node ../.github/scripts/run-quartz.mjs plugin install --from-config
    isolated "$arm" node ../.github/scripts/run-quartz.mjs build
  )
  isolated "$arm" node .github/scripts/project-knowledge.mjs --polish-titles
)
# Only if the graph is equivalent. Never upload or deploy either output.
build npm
build bun
verify_quartz "$scratch/npm/.quartz-src"
verify_quartz "$scratch/bun/.quartz-src"
node "$proof" manifest "$scratch/npm/.quartz-src/public" "$scratch/bun/.quartz-src/public"
echo "EXPERIMENT=PASS (one ordered cold pair; timings descriptive, lock SRI not installed-byte attestation)"
