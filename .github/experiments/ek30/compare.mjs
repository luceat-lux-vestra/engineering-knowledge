/**
 * Research-only proof for the pinned Quartz registry-only, hoisted install.
 * Pair expected npm-lock importers with installed importers, not physical paths
 * across installers. Equal name/version sets alone do not imply equal edges.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const hash = (s) => createHash("sha256").update(s).digest("hex");
const packageName = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;
const sri = /^sha512-[A-Za-z0-9+/]{86}==$/;
const version = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const registry = "https://registry.npmjs.org/";
const sorted = (xs) => [...xs].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
const map = (v = {}) => {
  assert(v && typeof v === "object" && !Array.isArray(v), "expected a dependency map");
  return Object.entries(v);
};
function validName(name) {
  assert(packageName.test(name) && name.split("/").every((x) => x !== "." && x !== ".."),
    "unsupported package name: " + name);
}
function pathName(p) {
  const parts = p.split("/");
  let name;
  for (let i = 0; i < parts.length; ) {
    assert.equal(parts[i++], "node_modules", "unsupported package placement: " + p);
    name = parts[i++];
    assert(name, "missing package name: " + p);
    if (name.startsWith("@")) {
      assert(i < parts.length, "incomplete scope: " + p);
      name += "/" + parts[i++];
    }
    validName(name);
  }
  return name;
}
function identity(name, v) {
  validName(name);
  assert(version.test(v), "unsupported version: " + name + "@" + v);
  return name + "@" + v;
}
function manifestPolicy(p) {
  assert(!p.bundleDependencies && !p.bundledDependencies && !p.link, "unsupported bundled/link dependency");
}
function edges(pkg, root) {
  manifestPolicy(pkg);
  const optional = new Set(map(pkg.optionalDependencies).map(([name]) => name));
  const result = {};
  for (const [kind, data] of [
    ["dependency", pkg.dependencies], ["optional", pkg.optionalDependencies],
    ["peer", pkg.peerDependencies], ...(root ? [["dev", pkg.devDependencies]] : []),
  ]) {
    for (const [name, spec] of sorted(map(data))) {
      validName(name);
      assert(typeof spec === "string" && spec.length > 0, "invalid version spec");
      if (kind === "dependency" && optional.has(name)) continue;
      const meta = pkg.peerDependenciesMeta?.[name];
      result[kind + ":" + name] = { name, spec, kind,
        optionalPeer: kind === "peer" && meta?.optional === true };
    }
  }
  // Unknown peer metadata must not silently modify resolution semantics.
  for (const [name, meta] of map(pkg.peerDependenciesMeta)) {
    assert(meta && Object.keys(meta).every((k) => k === "optional") &&
      (meta.optional === undefined || typeof meta.optional === "boolean"), "unsupported peer metadata");
    validName(name); // Registry manifests may include metadata without a declaration.
  }
  return result;
}

export function readNpmLock(root) {
  const lock = readJson(path.join(root, "package-lock.json"));
  assert.equal(lock.lockfileVersion, 3, "unsupported npm lockfile version");
  const packages = new Map(map(lock.packages));
  const rootPkg = packages.get("");
  assert(rootPkg && !rootPkg.workspaces, "unsupported root workspace");
  const identities = new Map();
  for (const [p, pkg] of packages) {
    assert(pkg && typeof pkg === "object" && !Array.isArray(pkg), "invalid lock entry");
    if (!p) continue;
    const name = pathName(p);
    assert(!pkg.name || pkg.name === name, "unsupported alias: " + p);
    manifestPolicy(pkg);
    const id = identity(name, pkg.version);
    const expectedUrl = registry + name + "/-/" + name.split("/").at(-1) + "-" + pkg.version + ".tgz";
    assert.equal(pkg.resolved, expectedUrl, "unexpected registry tarball: " + id);
    assert(sri.test(pkg.integrity), "missing exact SHA-512 integrity: " + id);
    if (identities.has(id)) assert.equal(pkg.integrity, identities.get(id), "conflicting SRI: " + id);
    identities.set(id, pkg.integrity);
  }
  return { packages, identities };
}

// Only accept the conventional Node hoisted layout. Symlink/link/isolated-store
// layouts are deliberately rejected, not guessed at.
function stat(p) {
  try { return lstatSync(p); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}
function directory(p) {
  const s = stat(p);
  assert(s?.isDirectory() && !s.isSymbolicLink(), "not a physical directory: " + p);
}
function plainFile(p) {
  const s = stat(p);
  assert(s?.isFile() && !s.isSymbolicLink(), "not a regular file: " + p);
}
function installed(root) {
  directory(root);
  const result = new Map();
  function add(p) {
    const full = path.join(root, p);
    directory(full);
    const file = path.join(full, "package.json");
    plainFile(file);
    const pkg = readJson(file);
    assert.equal(pkg.name, pathName(p), "unexpected package name or alias: " + p);
    identity(pkg.name, pkg.version);
    result.set(p, pkg);
    walk(p);
  }
  function walk(p) {
    const nm = path.posix.join(p, "node_modules");
    const full = path.join(root, nm);
    if (!stat(full)) return;
    directory(full);
    for (const name of readdirSync(full).sort()) {
      if (name === ".bin") { directory(path.join(full, name)); continue; }
      if (name === ".package-lock.json") { plainFile(path.join(full, name)); continue; }
      if (name.startsWith("@")) {
        directory(path.join(full, name));
        for (const member of readdirSync(path.join(full, name)).sort()) {
          add(path.posix.join(nm, name, member));
        }
      } else {
        assert(!name.startsWith("."), "unknown node_modules metadata/layout: " + name);
        add(path.posix.join(nm, name));
      }
    }
  }
  const file = path.join(root, "package.json");
  plainFile(file);
  result.set("", readJson(file));
  assert(!result.get("").workspaces, "unsupported root workspace");
  walk("");
  // Node resolution must not escape into parent installations.
  for (let dir = path.dirname(root); ; dir = path.dirname(dir)) {
    assert(!stat(path.join(dir, "node_modules")), "ancestor node_modules outside proof root: " + dir);
    if (dir === path.dirname(dir)) break;
  }
  return result;
}

// Search the importing directory, then each ancestor; Node skips ancestors
// named node_modules when constructing its module lookup paths.
function resolve(packages, importer, name) {
  for (let dir = importer; ; dir = path.posix.dirname(dir)) {
    if (path.posix.basename(dir) !== "node_modules") {
      const p = path.posix.join(dir, "node_modules", name);
      if (packages.has(p)) return p;
    }
    if (!dir || dir === ".") return null;
  }
}
function compatible(pkg, platform) {
  for (const [key, value] of [["os", platform.os], ["cpu", platform.cpu], ["libc", platform.libc]]) {
    const items = pkg[key];
    if (items === undefined) continue;
    assert(Array.isArray(items) && items.every((x) => typeof x === "string" && x.length > 0),
      "unsupported platform metadata: " + key);
    assert(value, "cannot determine platform " + key);
    if (items.includes("!" + value)) return false;
    const positives = items.filter((x) => !x.startsWith("!"));
    if (positives.length && !positives.includes(value) && !positives.includes("any")) return false;
  }
  return true;
}
const host = () => ({ os: process.platform, cpu: process.arch,
  libc: process.platform === "linux" && process.report.getReport().header.glibcVersionRuntime ? "glibc" : undefined });

export function assertInstalled(lock, root, platform = host()) {
  const { packages, identities } = lock;
  const actual = installed(path.resolve(root));
  const queue = [["", ""]];
  const pairs = new Set();
  const reached = new Set();
  const canonical = new Map();
  for (let i = 0; i < queue.length; i++) {
    const [expectedPath, actualPath] = queue[i];
    const pair = JSON.stringify([expectedPath, actualPath]);
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    reached.add(actualPath);
    const expected = packages.get(expectedPath);
    const found = actual.get(actualPath);
    const expectedName = expectedPath ? pathName(expectedPath) : expected.name;
    const expectedId = identity(expectedName, expected.version);
    assert.equal(identity(found.name, found.version), expectedId, "wrong resolution: " + expectedPath);
    if (expectedPath) {
      assert.equal(identities.get(expectedId), expected.integrity, "missing npm lock authority: " + expectedId);
      assert(compatible(expected, platform) && compatible(found, platform), "installed incompatible platform package: " + expectedId);
    }
    const declarations = edges(expected, !expectedPath);
    assert.deepEqual(edges(found, !actualPath), declarations, "different declarations: " + expectedId);
    assert.deepEqual(found.peerDependenciesMeta ?? {}, expected.peerDependenciesMeta ?? {},
      "different peer metadata: " + expectedId);
    for (const [key, edge] of sorted(Object.entries(declarations))) {
      const source = expectedPath || "<root>";
      let pinned = resolve(packages, expectedPath, edge.name);
      const resolved = resolve(actual, actualPath, edge.name);
      let absence = null;
      if (pinned === null) {
        assert(edge.kind === "peer", "missing non-peer lock edge: " + source + " -> " + key);
        // Baseline explicitly uses npm legacy-peer-deps. Missing declared peers
        // must remain missing, even when a peer is marked required.
        absence = edge.optionalPeer ? "peer-optional-absent" : "peer-legacy-absent";
      } else if (!compatible(packages.get(pinned), platform)) {
        assert(packages.get(pinned).optional === true && (edge.kind === "optional" || edge.kind === "peer"),
          "unsupported nonoptional platform edge: " + source + " -> " + key);
        absence = "platform-optional-absent";
        pinned = null;
      }
      const label = source + " -> " + key;
      let target = absence;
      if (pinned === null) {
        assert.equal(resolved, null, "unexpected resolution: " + label);
      } else {
        assert.notEqual(resolved, null, "missing installed edge: " + label);
        const pinnedIdentity = identity(pathName(pinned), packages.get(pinned).version);
        assert.equal(identity(actual.get(resolved).name, actual.get(resolved).version), pinnedIdentity,
          "wrong installed edge: " + label);
        target = pinnedIdentity + "#" + packages.get(pinned).integrity;
        queue.push([pinned, resolved]);
      }
      const row = JSON.stringify([source, key, edge.spec, edge.optionalPeer]);
      if (canonical.has(row)) assert.equal(canonical.get(row), target, "inconsistent repeated path pairing: " + label);
      canonical.set(row, target);
    }
  }
  // No installed identity is excused as "just another package version in lock".
  for (const p of actual.keys()) assert(reached.has(p), "unreachable installed package: " + p);
  const rows = sorted(canonical.entries());
  const absences = Object.create(null);
  for (const [, v] of rows) if (v.endsWith("-absent")) absences[v] = (absences[v] ?? 0) + 1;
  return { instances: actual.size - 1, pairs: pairs.size - 1, edges: rows.length, absences,
    graphSha256: hash(JSON.stringify(rows)) };
}

export function assertBunLock(lock, bunLock) {
  assert.equal(bunLock.lockfileVersion, 1, "unsupported Bun lock version");
  assert.equal(bunLock.configVersion, 0, "unsupported Bun config version");
  assert.deepEqual(Object.keys(bunLock.workspaces), [""], "unsupported Bun workspace");
  const root = bunLock.workspaces[""];
  assert.equal(root.name, lock.packages.get("").name, "Bun root identity drift");
  assert.deepEqual(edges(root, true), edges(lock.packages.get(""), true), "Bun root declaration drift");
  const identities = new Map();
  for (const [p, tuple] of map(bunLock.packages)) {
    assert(Array.isArray(tuple) && tuple.length === 4 && typeof tuple[0] === "string" &&
      typeof tuple[1] === "string" && tuple[2] && typeof tuple[2] === "object" &&
      !Array.isArray(tuple[2]) && sri.test(tuple[3]), "unsupported Bun package record: " + p);
    const at = tuple[0].lastIndexOf("@");
    const name = tuple[0].slice(0, at);
    const v = tuple[0].slice(at + 1);
    const id = identity(name, v);
    // Bun's blank registry field denotes its explicit configured default.
    const expectedUrl = registry + name + "/-/" + name.split("/").at(-1) + "-" + v + ".tgz";
    assert(tuple[1] === "" || tuple[1] === expectedUrl, "Bun alternate source: " + id);
    assert.equal(tuple[3], lock.identities.get(id), "Bun unexpected identity/SRI: " + id);
    // A Bun package key is a path of registry package names (scopes consume two
    // components); check all names and forbid aliases/unsupported source keys.
    const parts = p.split("/");
    let last;
    for (let i = 0; i < parts.length; ) {
      last = parts[i++];
      if (last.startsWith("@")) {
        assert(i < parts.length, "incomplete Bun scope: " + p);
        last += "/" + parts[i++];
      }
      validName(last);
    }
    assert.equal(last, name, "Bun alias/key mismatch: " + p);
    identities.set(id, tuple[3]);
  }
  assert.equal(identities.size, lock.identities.size, "Bun lock identity coverage differs");
  return { instances: Object.keys(bunLock.packages).length, identities: identities.size,
    integritySha256: hash(JSON.stringify(sorted(identities.entries()))) };
}

export function outputManifest(root) {
  const result = [];
  directory(root);
  function walk(relative) {
    for (const name of readdirSync(path.join(root, relative)).sort()) {
      const p = path.posix.join(relative, name);
      const file = path.join(root, p);
      const s = lstatSync(file);
      if (s.isDirectory() && !s.isSymbolicLink()) walk(p);
      else { plainFile(file); result.push([p, hash(readFileSync(file))]); }
    }
  }
  walk("");
  assert(result.length, "empty built site");
  return sorted(result);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [, , mode, npmRoot, bunRoot] = process.argv;
  if (mode === "manifest") {
    const left = outputManifest(npmRoot);
    const right = outputManifest(bunRoot);
    assert.equal(hash(JSON.stringify(left)), hash(JSON.stringify(right)), "built output manifest differs");
    console.log(JSON.stringify({ files: left.length, outputSha256: hash(JSON.stringify(left)) }));
  } else {
    const lock = readNpmLock(npmRoot);
    const npmResult = assertInstalled(lock, npmRoot);
    console.log("npm graph: " + JSON.stringify(npmResult));
    if (mode === "npm-only") process.exit(0);
    assert.equal(mode, "compare");
    const parsed = spawnSync("bun", ["-e", "console.log(JSON.stringify(Bun.JSONC.parse(await Bun.file(process.argv[1]).text())))",
      "--", path.resolve(bunRoot, "bun.lock")], { encoding: "utf8", timeout: 15_000, maxBuffer: 4_000_000 });
    assert(!parsed.error && parsed.status === 0 && !parsed.signal, "Bun JSONC parsing failed");
    const bunLockResult = assertBunLock(lock, JSON.parse(parsed.stdout));
    console.log("Bun lock: " + JSON.stringify(bunLockResult));
    const bunResult = assertInstalled(lock, bunRoot);
    console.log("Bun graph: " + JSON.stringify(bunResult));
    assert.equal(npmResult.graphSha256, bunResult.graphSha256, "canonical dependency edge digest differs");
    console.log("GRAPH_AND_LOCK_EQUIVALENCE=PASS");
  }
}
