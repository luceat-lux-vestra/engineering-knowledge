import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const installer = fileURLToPath(new URL("./install-quartz.sh", import.meta.url));

test("rejects generated state before Bun can read a preexisting lock or modules", (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "quartz-clean-install-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const quartz = path.join(cwd, ".quartz-src");
  const bin = path.join(cwd, "bin");
  fs.mkdirSync(quartz);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh
case "$*" in
  "rev-parse --show-toplevel") pwd ;;
  "rev-parse HEAD"|"-C .. rev-parse HEAD:.quartz-src") printf 'pinned-quartz\\n' ;;
  "ls-files --error-unmatch package-lock.json") test -f package-lock.json ;;
  *) exit 99 ;;
esac
`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "bun"), '#!/bin/sh\necho "unexpected Bun invocation" >&2\nexit 88\n', { mode: 0o755 });
  fs.writeFileSync(path.join(quartz, "package-lock.json"), "{}\n");
  const run = () => spawnSync("bash", [installer], {
    cwd,
    env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH },
    encoding: "utf8",
  });

  const clean = run();
  assert.equal(clean.status, 88, clean.stderr);
  assert.match(clean.stderr, /unexpected Bun invocation/);
  for (const name of ["bun.lock", "bun.lockb", "node_modules"]) {
    const file = path.join(quartz, name);
    for (const create of [() => fs.writeFileSync(file, "stale"), () => fs.symlinkSync("missing", file)]) {
      create();
      const result = run();
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stderr, "Refusing preexisting Quartz install input: " + name + "\n");
      fs.unlinkSync(file);
    }
  }
});
