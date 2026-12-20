import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

// Use the checked-out Quartz parser and its npm-ci lockfile.
const require = createRequire(new URL("../../.quartz-src/package.json", import.meta.url));
const yaml = require("js-yaml");
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const [{ unified }, { default: remarkParse }, { default: remarkFrontmatter }] =
  await Promise.all(["unified", "remark-parse", "remark-frontmatter"].map(load));
const parser = unified().use(remarkParse).use(remarkFrontmatter);
const root = fileURLToPath(new URL("../../", import.meta.url));
const roots = ["README.md", "concepts", "patterns", "systems"];
const ignored = new Set(["private", "templates", ".obsidian"]);
const VALID_ISO_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](\d{2}):(\d{2}))$/;

function parseYamlFrontmatter(yamlText) {
  const parsed = yaml.load(String(yamlText), { schema: yaml.JSON_SCHEMA });
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("YAML frontmatter must be a mapping");
  }
  return parsed;
}

function isValidIsoTimestamp(value) {
  if (typeof value !== "string") return false;
  const match = value.match(VALID_ISO_TIMESTAMP);
  if (!match) return false;
  const [, yStr, mStr, dStr, hhStr, mmStr, ssStr, tz, offHStr, offMStr] = match;
  const [y, m, d, hh, mm, ss] = [yStr, mStr, dStr, hhStr, mmStr, ssStr].map(Number);
  if (hh > 23 || mm > 59 || ss > 59) return false;
  if (tz !== "Z") {
    const offH = Number(offHStr);
    const offM = Number(offMStr);
    if (offH > 23 || offM > 59) return false;
  }
  if (Number.isNaN(Date.parse(value))) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

export function inventory(repository) {
  const documents = new Map();
  function walk(rel) {
    const location = path.join(repository, rel);
    const stat = fs.lstatSync(location);
    if (stat.isSymbolicLink()) throw new Error("symlink in knowledge scope: " + rel);
    if (stat.isDirectory()) {
      if (ignored.has(path.posix.basename(rel))) {
        throw new Error("nonpublic directory in knowledge scope: " + rel);
      }
      for (const name of fs.readdirSync(location).sort()) walk(path.posix.join(rel, name));
      return;
    }
    if (!stat.isFile() || !rel.endsWith(".md")) {
      throw new Error("expected Markdown source, got: " + rel);
    }
    documents.set(rel, fs.readFileSync(location, "utf8"));
  }
  for (const entry of roots) walk(entry);
  return documents;
}

function visit(node, fn) {
  fn(node);
  for (const child of node.children ?? []) visit(child, fn);
}
function textOf(node) {
  return node.value ?? (node.children ?? []).map(textOf).join("");
}

function target(file, url) {
  if (url.startsWith("#")) return null;
  if (/^(https?:|mailto:)/i.test(url)) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url)) {
    throw new Error("unsupported nonrelative link: " + url);
  }
  const decoded = decodeURIComponent(url.split(/[?#]/, 1)[0]);
  if (!decoded || decoded.startsWith("/") || decoded.includes("\\") || decoded.includes("\0")) {
    throw new Error("invalid relative link: " + url);
  }
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), decoded));
  // README is projected as index.md, not a portable cross-document target.
  if (resolved === "README.md" || resolved === ".." || resolved.startsWith("../")) {
    throw new Error("link has no portable knowledge projection: " + url);
  }
  return resolved;
}

export function validate(documents) {
  const parsed = new Map();
  const owners = new Map();
  for (const [file, source] of documents) {
    const tree = parser.parse(source);
    parsed.set(file, tree);
    const title = tree.children.find((node) => node.type === "heading" && node.depth === 1);
    if (title) {
      const name = textOf(title).trim();
      owners.set(name, [...(owners.get(name) ?? []), file]);
    }
  }
  const errors = [];
  for (const [file, tree] of parsed) {
    if (file !== "README.md") {
      const yamlNode = tree.children[0]?.type === "yaml" ? tree.children[0] : null;
      if (!yamlNode) {
        errors.push(file + ": missing required YAML frontmatter (title, date)");
      } else {
        let fields;
        try {
          fields = parseYamlFrontmatter(yamlNode.value);
        } catch (error) {
          errors.push(file + ": invalid YAML frontmatter: " + error.message);
          fields = {};
        }
        const slug = path.posix.basename(file, ".md");
        const fmTitle = typeof fields.title === "string" ? fields.title.trim() : "";
        const fmDate = typeof fields.date === "string" ? fields.date : "";
        if (!fmTitle) {
          errors.push(file + ": missing required frontmatter title");
        } else if (fmTitle === slug) {
          errors.push(file + ": frontmatter title must not equal slug");
        }
        if (Object.hasOwn(fields, "published") || Object.hasOwn(fields, "publishDate")) {
          errors.push(file + ": use frontmatter date instead of published/publishDate");
        }
        if (!isValidIsoTimestamp(fmDate)) {
          errors.push(file + ": frontmatter date must be an ISO 8601 timestamp with timezone");
        }
      }
    }
    const definitions = new Map();
    visit(tree, (node) => {
      if (node.type === "definition" && !definitions.has(node.identifier)) {
        definitions.set(node.identifier, node.url);
      }
    });
    function linkTarget(node) {
      if (node.type === "link" || node.type === "image") return node.url;
      if (node.type === "linkReference" || node.type === "imageReference") {
        return definitions.get(node.identifier);
      }
    }
    function check(node) {
      const url = linkTarget(node);
      if (url !== undefined) {
        try {
          const resolved = target(file, url);
          if (resolved !== null && !documents.has(resolved)) {
            errors.push(file + ": broken or nonpublished internal link " + url);
          }
        } catch (error) {
          errors.push(file + ": " + error.message);
        }
      }
      if (node.type === "text" && /\[\[[^\n]+?\]\]/.test(node.value)) {
        errors.push(file + ": use relative Markdown links instead of wiki links");
      }
      if (node.type === "html" && /\b(?:href|src)\s*=/i.test(node.value)) {
        errors.push(file + ": use Markdown for links/images");
      }
    }
    visit(tree, check);
    let related = false;
    for (const node of tree.children) {
      if (node.type === "heading" && node.depth <= 2) {
        related = node.depth === 2 && textOf(node).trim() === "Related";
      } else if (related && node.type === "list") {
        for (const item of node.children) {
          const label = textOf(item).trim();
          const candidates = (owners.get(label) ?? []).filter((owner) => owner !== file);
          if (!candidates.length) continue;
          let correct = false;
          visit(item, (child) => {
            if (child.type !== "link" && child.type !== "linkReference") return;
            try { correct ||= candidates.includes(target(file, linkTarget(child))); }
            catch { /* general link validation reports invalid target */ }
          });
          if (!correct) errors.push(file + ': Related item "' + label + '" must link to its existing note');
        }
      }
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
}

export function project(repository, output) {
  const documents = inventory(repository);
  validate(documents);
  // Validate completely before replacing generated output.
  if (fs.existsSync(output) && !fs.lstatSync(output).isDirectory()) {
    throw new Error("projection output must be a real directory");
  }
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  for (const [file, content] of documents) {
    const dest = path.join(output, file === "README.md" ? "index.md" : file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }
  return documents.size;
}

// Use output offsets to change only the duplicate rendered heading. Quartz
// remains authoritative for heading/alias IDs and numbering elsewhere.
export async function removeRenderedDuplicate(html, title, redundant) {
  const { parse } = await load("parse5");
  const get = (node, name) => node.attrs?.find((attr) => attr.name === name)?.value;
  const walk = (node, cb) => {
    cb(node);
    for (const child of node.childNodes ?? []) walk(child, cb);
  };
  const inspect = (source) => {
    const titleNodes = [], articles = [], ids = new Map();
    walk(parse(source, { sourceCodeLocationInfo: true }), (node) => {
      if (node.tagName === "h1" && get(node, "data-quartz-component") === "ArticleTitle") titleNodes.push(node);
      if (node.tagName === "article" && get(node, "data-quartz-component") === "ContentPage") articles.push(node);
      const id = get(node, "id");
      if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
    });
    if (titleNodes.length !== 1 || articles.length !== 1) throw new Error("unexpected Quartz title or article structure");
    const text = (node) => node.nodeName === "#text" ? node.value :
      (get(node, "aria-hidden") === "true" ? "" : (node.childNodes ?? []).map(text).join(""));
    if (text(titleNodes[0]).trim() !== title) throw new Error("unexpected Quartz article title");
    const headings = [];
    walk(articles[0], (node) => { if (node.tagName === "h1") headings.push(node); });
    return { headings, ids, text };
  };
  const { headings, ids, text } = inspect(html);
  const first = headings[0];
  if (!redundant) return html;
  if (first?.tagName !== "h1" || (get(first, "data-heading") ?? text(first)).trim() !== title ||
      !first.sourceCodeLocation?.endTag) throw new Error("expected redundant leading Quartz heading");
  const fragments = [];
  walk(first, (node) => {
    const id = get(node, "id");
    if (id) fragments.push(id);
  });
  const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  const { startOffset, endOffset } = first.sourceCodeLocation;
  const anchors = fragments.map((id) => `<span id="${escape(id)}"></span>`).join("");
  const result = html.slice(0, startOffset) + anchors + html.slice(endOffset);
  const checked = inspect(result);
  if (checked.headings.length !== headings.length - 1 ||
      checked.ids.size !== ids.size || [...ids].some(([id, count]) => checked.ids.get(id) !== count))
    throw new Error("Quartz title removal did not preserve heading fragments");
  return result;
}

async function polishRenderedTitles(repository, out) {
  const { slugifyFilePath } = await import(new URL("../../.quartz-src/node_modules/@quartz-community/utils/dist/path.js", import.meta.url));
  const changes = [];
  for (const [file, source] of inventory(repository)) {
    if (file === "README.md") continue;
    const [frontmatter, first] = parser.parse(source).children;
    const title = parseYamlFrontmatter(frontmatter.value).title.trim();
    const redundant = first?.type === "heading" && first.depth === 1 &&
      first.children.length === 1 && first.children[0].type === "text" &&
      textOf(first).trim() === title;
    const target = path.join(out, slugifyFilePath(file, true) + ".html");
    const html = fs.readFileSync(target, "utf8");
    try {
      const revised = await removeRenderedDuplicate(html, title, redundant);
      if (html !== revised) changes.push([target, revised]);
    } catch (error) {
      throw new Error(file + ": " + error.message);
    }
  }
  for (const [target, html] of changes) fs.writeFileSync(target, html);
  return changes.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--polish-titles") {
    const count = await polishRenderedTitles(root, path.join(root, ".quartz-src", "public"));
    console.log("Quartz title and fragment check: PASS (" + count + " deduplicated notes)");
  } else {
    const count = project(root, path.join(root, ".quartz-src", "content"));
    console.log("Knowledge validation and projection: PASS (" + count + " Markdown files)");
  }
}
