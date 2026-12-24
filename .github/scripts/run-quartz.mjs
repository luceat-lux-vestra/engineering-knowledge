import { spawnSync } from "node:child_process";
import { accessSync, constants, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function isInside(root, file) {
  const relative = path.relative(root, file);
  return relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

function checkedFile(root, entry) {
  if (typeof entry !== "string" || !entry || path.posix.isAbsolute(entry) || path.win32.isAbsolute(entry)) {
    throw new Error("Quartz path must be a nonempty relative path.");
  }
  const candidate = path.resolve(root, entry);
  if (!isInside(root, candidate)) throw new Error("Quartz path leaves the pinned checkout.");
  const resolved = realpathSync(candidate);
  if (!isInside(root, resolved) || !statSync(resolved).isFile()) {
    throw new Error("Quartz path must resolve to a file inside the pinned checkout.");
  }
  return resolved;
}

export function resolveQuartzBin(checkout) {
  const root = realpathSync(checkout);
  const { name, bin } = JSON.parse(readFileSync(checkedFile(root, "package.json"), "utf8"));
  const entry = typeof bin === "string" && name?.split("/").at(-1) === "quartz"
    ? bin : bin?.quartz;
  const executable = checkedFile(root, entry);
  accessSync(executable, constants.X_OK);
  return executable;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const checkout = fileURLToPath(new URL("../../.quartz-src/", import.meta.url));
  // The executable's pinned shebang controls its Node flags, as it did under npx.
  const result = spawnSync(resolveQuartzBin(checkout), process.argv.slice(2), {
    cwd: checkout,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.signal) process.kill(process.pid, result.signal);
  else process.exitCode = result.status ?? 1;
}
