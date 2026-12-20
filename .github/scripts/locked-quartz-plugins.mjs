// Match the scoped package syntax of the pinned Quartz plugin resolver.
// Package names are never interpreted as URL, ref, path, or command arguments.
const scopedPackage = /^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;
// Registry package versions/tags/ranges are allowed; direct dependency
// aliases, files, Git references and tarball URLs are not host package specs.
const registrySpec = /^[0-9A-Za-z*<>=~^| +.-]+$/;
const error = () => new Error("The Bun-only Quartz build requires every configured plugin in the locked host dependency tree.");

export function requireLockedQuartzPlugins(config, manifest, lock, readInstalled) {
  const root = lock?.packages?.[""];
  if (!config || Object.hasOwn(config, "extends") ||
      !Array.isArray(config.plugins) || !config.plugins.length ||
      !manifest?.dependencies || !root?.dependencies) throw error();
  for (const entry of config.plugins) {
    const source = entry?.source;
    if (typeof source !== "string" || !scopedPackage.test(source) ||
        !Object.hasOwn(manifest.dependencies, source) || !Object.hasOwn(root.dependencies, source) ||
        manifest.dependencies[source] !== root.dependencies[source] ||
        typeof manifest.dependencies[source] !== "string" ||
        !registrySpec.test(manifest.dependencies[source])) throw error();

    const pinned = lock.packages[`node_modules/${source}`];
    if (!pinned || pinned.link || (pinned.name !== undefined && pinned.name !== source) ||
        typeof pinned.version !== "string" || !pinned.version ||
        typeof pinned.resolved !== "string" || !pinned.resolved.startsWith("https://") ||
        typeof pinned.integrity !== "string" || !/^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/.test(pinned.integrity)) {
      throw error();
    }
    const installed = readInstalled(source);
    if (installed?.name !== source || installed.version !== pinned.version) throw error();
  }
}
