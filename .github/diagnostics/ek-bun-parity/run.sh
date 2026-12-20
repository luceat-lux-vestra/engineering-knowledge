#!/usr/bin/env bash
# Scratch Linux/macOS diagnostic, not part of the publication workflow.
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
node_checkout="$(cd "$1" && pwd)"
bun_checkout="$(cd "$2" && pwd)"
expected_ref=341ef94b72612d98be342afabb404c38cbed8e45
test "$(git -C "$node_checkout" rev-parse HEAD)" = "$expected_ref"
test "$(git -C "$bun_checkout" rev-parse HEAD)" = "$expected_ref"
node_quartz="$(git -C "$node_checkout/.quartz-src" rev-parse HEAD)"
bun_quartz="$(git -C "$bun_checkout/.quartz-src" rev-parse HEAD)"
test "$node_quartz" = "$bun_quartz"
test "$node_quartz" = "$(git -C "$bun_checkout" rev-parse HEAD:.quartz-src)"
node --version; npm --version; bun --version
test "$(bun --version)" = '1.3.14'
clock() { python3 -c 'from datetime import datetime,timezone; print(datetime.now(timezone.utc).isoformat())'; }
if [[ "${PREPARED_DEPS:-0}" != 1 ]]; then
  (cd "$node_checkout/.quartz-src" && npm ci)
fi
clock > "$root/node.clock"
(
 cd "$node_checkout"
 node --test .github/scripts/project-knowledge.test.mjs
 node .github/scripts/project-knowledge.mjs
 cp site/quartz.config.yaml .quartz-src/quartz.config.yaml
 (cd .quartz-src && npx quartz plugin install --from-config && npx quartz build)
 node .github/scripts/project-knowledge.mjs --polish-titles
)
clock >> "$root/node.clock"
clock > "$root/bun.clock"
(cd "$bun_checkout" && bash .github/scripts/build-quartz-bun.sh)
clock >> "$root/bun.clock"
(
 cd "$bun_checkout/.quartz-src"
 bun - <<'JS'
import { simplifySlug } from "./quartz/util/path.ts";
const data = await Bun.file("public/static/contentIndex.json").json();
console.log(JSON.stringify(Object.entries(data).filter(([, note]) => !Object.hasOwn(note, "date")).map(([slug]) => "/" + encodeURI(simplifySlug(slug).replace(/^\/+/, "")))));
JS
) > "$root/fallback.json"
python3 "$root/compare.py" "$node_checkout/.quartz-src/public" "$bun_checkout/.quartz-src/public" "$root/node.clock" "$root/bun.clock" "$root/fallback.json"
