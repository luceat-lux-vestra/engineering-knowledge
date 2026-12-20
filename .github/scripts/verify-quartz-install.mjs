import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const severities = ["low", "moderate", "high", "critical"];
const packageName = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;

export function readAuditReport({ stdout, stderr, status, signal, error }) {
  const banner = (stderr ?? "").replace(/\u001b\[[0-9;]*m/g, "").trim();
  if (signal || error || !/^bun audit v\d+\.\d+\.\d+ \([0-9a-f]+\)$/.test(banner)) {
    throw new Error("Bun audit did not return a complete advisory report.");
  }
  const report = JSON.parse(stdout);
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    throw new Error("Invalid Bun advisory report.");
  }
  const findings = [];
  for (const [name, items] of Object.entries(report)) {
    if (!packageName.test(name) || !Array.isArray(items) || !items.length) {
      throw new Error("Invalid package in Bun advisory report.");
    }
    for (const item of items) {
      if (!Number.isSafeInteger(item?.id) || item.id <= 0 || !severities.includes(item.severity)) {
        throw new Error("Invalid finding in Bun advisory report.");
      }
      const link = /^https:\/\/github\.com\/advisories\/GHSA-[0-9a-z-]+$/.test(item.url) ? item.url : "";
      findings.push({ name, id: item.id, severity: item.severity, link });
    }
  }
  if (status !== (findings.length ? 1 : 0)) {
    throw new Error("Bun audit exit status disagrees with its advisory report.");
  }
  return findings;
}

function verifyInstalledVersions() {
  const manifest = readJson("package.json");
  const { packages } = readJson("package-lock.json");
  const locked = new Set(Object.entries(packages).filter(([p, v]) => p && v.version)
    .map(([p, v]) => (v.name ?? p.split("node_modules/").at(-1)) + "@" + v.version));
  const directNames = new Set([...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {})]);
  for (const name of directNames) {
    const expected = packages["node_modules/" + name];
    const actual = readJson("node_modules/" + name + "/package.json");
    if (!expected || actual.name !== (expected.name ?? name) || actual.version !== expected.version) {
      throw new Error("Installed direct dependency differs from the Quartz snapshot: " + name);
    }
  }
  function checkTree(dir) {
    if (!existsSync(dir)) return 0;
    let count = 0;
    for (const name of readdirSync(dir).filter((name) => !name.startsWith("."))) {
      const entry = path.join(dir, name);
      const found = name.startsWith("@") ? readdirSync(entry).map((sub) => path.join(entry, sub)) : [entry];
      for (const folder of found) {
        const { name, version } = readJson(path.join(folder, "package.json"));
        if (!locked.has(name + "@" + version)) throw new Error("Installed package is absent from the Quartz snapshot.");
        count += 1 + checkTree(path.join(folder, "node_modules"));
      }
    }
    return count;
  }
  console.log(`Quartz lock provenance: ${directNames.size} direct entries; ${checkTree("node_modules")} installed entries in the pinned snapshot.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , bun, home, config] = process.argv;
  verifyInstalledVersions();
  // Audit the exact temporary lock without inheriting a checkout's .npmrc,
  // home config, environment credentials, or alternate registry settings.
  for (const file of ["package.json", "bun.lock"]) copyFileSync(file, path.join(home, file));
  const result = spawnSync(bun, ["audit", "--json", "--config=" + config], {
    cwd: home,
    env: { PATH: process.env.PATH, HOME: home, CI: "true" },
    encoding: "utf8",
    timeout: 30_000,
  });
  const findings = readAuditReport(result);
  for (const { name, id, severity, link } of findings) {
    console.log(`::warning::Quartz dependency ${name}: ${severity} advisory ${id}${link ? " (" + link + ")" : ""}`);
  }
  // npm ci's audit was informational; preserve visibility without silently
  // changing the repository's severity policy. Transport/tool failures fail.
  console.log(`Quartz dependency audit: ${findings.length} advisory record(s).`);
}
