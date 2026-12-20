import assert from "node:assert/strict";
import test from "node:test";
import { requireLockedQuartzPlugins } from "./locked-quartz-plugins.mjs";

const source = "@independent-scope/sample-plugin";
const config = { plugins: [{ source }] };
const manifest = { dependencies: { [source]: "^1.2.0" } };
const snapshot = {
  packages: {
    "": manifest,
    [`node_modules/${source}`]: {
      version: "1.2.3",
      resolved: "https://registry.example/sample-plugin.tgz",
      integrity: "sha512-YQ==",
    },
  },
};
const installed = (name) => ({ name, version: "1.2.3" });
const check = (withConfig = config, withLock = snapshot, read = installed) =>
  requireLockedQuartzPlugins(withConfig, manifest, withLock, read);
const rejects = /requires every configured plugin in the locked host dependency tree/;

test("a locked and installed Quartz plugin can use an independent scope", () => {
  assert.doesNotThrow(() => check());
});
test("unsafe or unsupported source formats fail before accessing an install path", () => {
  for (const bad of ["github:example/repo", "https://example.test/plugin", "../plugin",
    "@independent/../plugin", "@independent/-plugin", "@independent/plugin;command",
    "unscoped-plugin", "@independent/sample-plugin@1", { repo: source }]) {
    assert.throws(() => check({ plugins: [{ source: bad }] }, snapshot, () => {
      assert.fail("unsupported source reached installed-package lookup");
    }), rejects);
  }
});
test("manifest, lock and actual installed name/version all have to match", () => {
  const altered = (change) => {
    const lock = structuredClone(snapshot);
    change(lock.packages, lock.packages[`node_modules/${source}`]);
    return lock;
  };
  for (const lock of [
    altered((p) => { p[""].dependencies[source] = "^9.0.0"; }),
    altered((p) => { delete p[`node_modules/${source}`]; }),
    altered((_p, q) => { q.resolved = "file:./local-fixture"; }),
    altered((_p, q) => { q.link = true; }),
    altered((_p, q) => { delete q.integrity; }),
    altered((_p, q) => { q.name = "@other-scope/alias"; }),
  ]) assert.throws(() => check(config, lock), rejects);
  for (const offRegistry of ["https://example.test/plugin.tgz", "file:./local-fixture", "github:example/repo", "npm:@other-scope/alias"]) {
    const badManifest = { dependencies: { [source]: offRegistry } };
    const badSnapshot = structuredClone(snapshot);
    badSnapshot.packages[""] = badManifest;
    assert.throws(() => requireLockedQuartzPlugins(config, badManifest, badSnapshot, installed), rejects);
  }
  assert.throws(() => check(config, snapshot, () => null), rejects);
  assert.throws(() => check(config, snapshot, () => installed("@other-scope/alias")), rejects);
  assert.throws(() => check(config, snapshot, (name) => ({ name, version: "1.2.4" })), rejects);
  assert.throws(() => check({ ...config, extends: "other.yml" }), rejects);
});
