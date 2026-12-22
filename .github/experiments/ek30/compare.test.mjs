import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { assertInstalled, assertBunLock, readNpmLock, outputManifest } from "./compare.mjs";

const platform = { os: "linux", cpu: "x64", libc: "glibc" };
const root = { name: "root", version: "1.0.0", dependencies: { a: "1", b: "1" },
  devDependencies: { dev: "1" } };
const nameAt = (p) => p.split("node_modules/").at(-1);
const pkg = (p, version = "1.0.0", extra = {}) => {
  const name = nameAt(p);
  return { version, resolved: "https://registry.npmjs.org/" + name + "/-/" + name.split("/").at(-1) + "-" + version + ".tgz",
    integrity: "sha512-" + createHash("sha512").update(name + "@" + version).digest("base64"), ...extra };
};
const json = (p, obj) => { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(obj)); };
const n = (name) => "node_modules/" + name;
const sub = (parent, name) => parent + "/" + n(name);
const normal = () => ({
  "": root,
  [n("a")]: pkg(n("a"), "1.0.0", { dependencies: { shared: "*", b: "*" } }),
  [n("b")]: pkg(n("b"), "1.0.0", { dependencies: { shared: "*", a: "*" } }),
  [n("dev")]: pkg(n("dev")),
  [n("shared")]: pkg(n("shared"), "1.0.0"),
  [sub(n("b"), "shared")]: pkg(n("shared"), "2.0.0"),
});
function fixture(t, packages = normal()) {
  const dir = mkdtempSync(path.join(tmpdir(), "ek30-graph-fixture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  json(path.join(dir, "package-lock.json"), { lockfileVersion: 3, packages });
  function install(location, layout) {
    for (const [p, v] of Object.entries(layout)) {
      json(path.join(location, p, "package.json"), p ? { ...v, name: nameAt(p) } : v);
    }
    return location;
  }
  return { dir, lock: () => readNpmLock(dir), install: (label, layout = packages) =>
    install(path.join(dir, label), layout) };
}
function bunLock(packages) {
  const root = packages[""];
  return { lockfileVersion: 1, configVersion: 0, workspaces: { "": root },
    packages: Object.fromEntries(Object.entries(packages).filter(([p]) => p)
      .map(([p, v]) => [p.replaceAll("node_modules/", ""), [nameAt(p) + "@" + v.version, "", {}, v.integrity]])) };
}

test("equal reachable edges allow different hoisting and cycles", (t) => {
  const p = normal();
  const f = fixture(t, p);
  const a = f.install("baseline");
  p[sub(n("a"), "shared")] = p[n("shared")];
  delete p[n("shared")];
  const b = f.install("alternate", p);
  const first = assertInstalled(f.lock(), a, platform);
  const second = assertInstalled(f.lock(), b, platform);
  assert.equal(first.graphSha256, second.graphSha256);
  assert.equal(first.instances, 5);
  assert.equal(first.edges, 7);
});

test("same installed name/version set cannot hide swapped importer edges", (t) => {
  const p = normal();
  const f = fixture(t, p);
  [p[n("shared")], p[sub(n("b"), "shared")]] = [p[sub(n("b"), "shared")], p[n("shared")]];
  assert.throws(() => assertInstalled(f.lock(), f.install("swapped", p), platform), /wrong installed edge/);
});

test("missing dev root edge is rejected", (t) => {
  const p = normal(); const f = fixture(t, p);
  delete p[n("dev")];
  assert.throws(() => assertInstalled(f.lock(), f.install("missing-dev", p), platform), /missing installed edge/);
});

test("legacy peer absence must be preserved, even when a nested peer is already in the lock", (t) => {
  const p = normal();
  p[n("a")].peerDependencies = { peer: "*" };
  p[n("b")].dependencies.peer = "*";
  p[sub(n("b"), "peer")] = pkg(n("peer"));
  const f = fixture(t, p);
  assert.equal(assertInstalled(f.lock(), f.install("legacy"), platform).absences["peer-legacy-absent"], 1);
  p[n("peer")] = p[sub(n("b"), "peer")]; delete p[sub(n("b"), "peer")];
  assert.throws(() => assertInstalled(f.lock(), f.install("new-peer", p), platform), /unexpected resolution/);
});

test("platform optional and optional-peer absences are distinguished; supported optional cannot disappear", (t) => {
  const p = normal();
  p[n("a")].optionalDependencies = { native: "1", present: "1" };
  p[n("a")].peerDependencies = { missing: "*" };
  p[n("a")].peerDependenciesMeta = { missing: { optional: true } };
  p[n("native")] = pkg(n("native"), "1.0.0", { os: ["darwin"], optional: true });
  p[n("present")] = pkg(n("present"), "1.0.0", { os: ["linux"], cpu: ["x64"], libc: ["glibc"], optional: true });
  const f = fixture(t, p);
  delete p[n("native")];
  const result = assertInstalled(f.lock(), f.install("platform"), platform);
  assert.equal(result.absences["platform-optional-absent"], 1);
  assert.equal(result.absences["peer-optional-absent"], 1);
  delete p[n("present")];
  assert.throws(() => assertInstalled(f.lock(), f.install("missing-optional", p), platform), /missing installed edge/);
});

test("required/optional peer metadata drift is rejected", (t) => {
  const p = normal();
  p[n("a")].peerDependencies = { peer: "1" };
  p[n("a")].peerDependenciesMeta = { peer: { optional: true } };
  const f = fixture(t, p);
  p[n("a")].peerDependenciesMeta = { peer: { optional: false } };
  assert.throws(() => assertInstalled(f.lock(), f.install("drift"), platform), /different declarations/);
});

test("unreachable duplicate locked identity is rejected, not excused by membership", (t) => {
  const p = normal(), f = fixture(t, p);
  p[sub(n("dev"), "shared")] = p[n("shared")];
  assert.throws(() => assertInstalled(f.lock(), f.install("extra"), platform), /unreachable installed package/);
});

test("registry aliases and symlink package roots fail closed", (t) => {
  const p = normal(), f = fixture(t, p);
  const installedRoot = f.install("links");
  rmSync(path.join(installedRoot, n("a")), { recursive: true });
  symlinkSync(path.join(installedRoot, n("b")), path.join(installedRoot, n("a")), "dir");
  assert.throws(() => assertInstalled(f.lock(), installedRoot, platform), /not a physical directory/);
  p[n("a")].name = "different";
  assert.throws(() => fixture(t, p).lock(), /unsupported alias/);
});

test("nested scoped packages resolve without requiring equal hoist paths", (t) => {
  const p = normal();
  p[n("a")].dependencies["@scope/lib"] = "*";
  p[n("@scope/lib")] = pkg(n("@scope/lib"));
  const f = fixture(t, p);
  const original = assertInstalled(f.lock(), f.install("scoped"), platform);
  p[sub(n("a"), "@scope/lib")] = p[n("@scope/lib")];
  delete p[n("@scope/lib")];
  const alternate = assertInstalled(f.lock(), f.install("scoped-alternate"), platform);
  assert.equal(alternate.graphSha256, original.graphSha256);
});

test("npm lock conflicting SRI for same identity fails closed", (t) => {
  const p = normal();
  p[sub(n("dev"), "shared")] = { ...p[n("shared")], integrity: p[n("dev")].integrity };
  assert.throws(() => fixture(t, p).lock(), /conflicting SRI/);
});

test("Bun full lock exact identity/SRI set including unsupported platform entries", (t) => {
  const p = normal();
  p[n("a")].optionalDependencies = { native: "1" };
  p[n("native")] = pkg(n("native"), "1.0.0", { os: ["darwin"], optional: true });
  const f = fixture(t, p), lock = f.lock(), b = bunLock(p);
  assert.equal(assertBunLock(lock, b).identities, 6);
  const missing = structuredClone(b); delete missing.packages.native;
  assert.throws(() => assertBunLock(lock, missing), /identity coverage differs/);
  const drift = structuredClone(b); drift.packages.native[3] = p[n("dev")].integrity;
  assert.throws(() => assertBunLock(lock, drift), /unexpected identity\/SRI/);
  const source = structuredClone(b); source.packages.native[1] = "https://example.invalid/native.tgz";
  assert.throws(() => assertBunLock(lock, source), /alternate source/);
  const alias = structuredClone(b); alias.packages.alias = alias.packages.native; delete alias.packages.native;
  assert.throws(() => assertBunLock(lock, alias), /alias\/key mismatch/);
});

test("Bun lock duplicate physical placement need not be identical", (t) => {
  const p = normal(), f = fixture(t, p), b = bunLock(p);
  b.packages["dev/shared"] = b.packages.shared;
  assert.equal(assertBunLock(f.lock(), b).identities, 5);
});

test("unlocked optional edge is not treated as platform absence", (t) => {
  const p = normal(); p[n("a")].optionalDependencies = { missing: "1" };
  const f = fixture(t, p);
  assert.throws(() => assertInstalled(f.lock(), f.install("unlocked"), platform), /missing non-peer lock edge/);
});

test("output manifest hashes all files, even dot files and binary content", (t) => {
  const f = fixture(t);
  const left = path.join(f.dir, "l"), right = path.join(f.dir, "r");
  for (const x of [left, right]) {
    mkdirSync(x);
    writeFileSync(path.join(x, "index.html"), "<p>Same</p>");
    writeFileSync(path.join(x, ".binary"), Buffer.from([0, 255, 2]));
  }
  assert.deepEqual(outputManifest(left), outputManifest(right));
  writeFileSync(path.join(right, ".binary"), Buffer.from([0, 254, 2]));
  assert.notDeepEqual(outputManifest(left), outputManifest(right));
});
