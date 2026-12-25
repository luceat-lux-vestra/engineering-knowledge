import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { resolveQuartzBin } from "./run-quartz.mjs";

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quartz-launch-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, ".quartz-src");
  fs.mkdirSync(root);
  const bin = path.join(root, "entry");
  const outside = path.join(dir, "outside");
  for (const file of [bin, outside]) {
    fs.writeFileSync(file, '#!/bin/sh\nprintf "%s\\n" "$1"\nexit 7\n', { mode: 0o755 });
  }
  const manifest = (value) => fs.writeFileSync(path.join(root, "package.json"),
    JSON.stringify({ name: "@jackyzha0/quartz", bin: value }));
  manifest({ quartz: "./entry" });
  return { dir, root, bin, outside, manifest };
}

test("resolves both Quartz manifest bin forms", (t) => {
  const { root, bin, manifest } = fixture(t);
  for (const value of [{ quartz: "./entry" }, "./entry"]) {
    manifest(value);
    assert.equal(resolveQuartzBin(root), fs.realpathSync(bin));
  }
});

test("rejects absolute and escaped paths, symlink escapes and unusable entries", (t) => {
  const { root, bin, outside, manifest } = fixture(t);
  fs.symlinkSync(outside, path.join(root, "alias"));
  fs.mkdirSync(path.join(root, "directory"));
  for (const value of [outside, "../outside", "./alias", "./directory", "./missing", ""]) {
    manifest({ quartz: value });
    assert.throws(() => resolveQuartzBin(root));
  }
  fs.chmodSync(bin, 0o644);
  manifest({ quartz: "./entry" });
  assert.throws(() => resolveQuartzBin(root), { code: "EACCES" });
});

test("dispatches through a symlink and preserves arguments and exit status", (t) => {
  const { dir } = fixture(t);
  const script = path.join(dir, ".github", "scripts", "run-quartz.mjs");
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.copyFileSync(new URL("./run-quartz.mjs", import.meta.url), script);
  const alias = path.join(dir, "quartz.mjs");
  fs.symlinkSync(script, alias);
  for (const entry of [script, alias]) {
    const result = spawnSync(process.execPath, [entry, "quoted argument"], { encoding: "utf8" });
    assert.equal(result.status, 7, result.stderr);
    assert.equal(result.stdout, "quoted argument\n");
  }
});
