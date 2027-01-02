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
  const catalogued = new Set();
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
          } else if (file === "README.md" && resolved !== null &&
              (node.type === "link" || node.type === "linkReference")) {
            catalogued.add(resolved);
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
  for (const file of documents.keys()) {
    if (file !== "README.md" && !catalogued.has(file)) {
      errors.push("README.md: catalogue missing published note " + file);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
}

function projectHomepage(source) {
  // The projected homepage gets metadata from the authored README.
  // No second title/description source, no source Markdown rewriting.
  const tree = parser.parse(source);
  if (tree.children[0]?.type === "yaml") {
    throw new Error("README.md: homepage metadata is derived, not authored as frontmatter");
  }
  const heading = tree.children.findIndex((node) => node.type === "heading" && node.depth === 1);
  const title = heading < 0 ? "" : textOf(tree.children[heading]).trim();
  if (!title) throw new Error("README.md: homepage requires an H1 title");
  const description = tree.children.slice(heading + 1)
    .filter((node) => node.type === "paragraph")
    .map((node) => textOf(node).trim())
    .find(Boolean);
  if (!description) throw new Error("README.md: homepage requires a textual description");
  return `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n---\n\n${source}`;
}

export function project(repository, output) {
  const documents = inventory(repository);
  validate(documents);
  const homepage = projectHomepage(documents.get("README.md"));
  // Validate completely before replacing generated output.
  if (fs.existsSync(output) && !fs.lstatSync(output).isDirectory()) {
    throw new Error("projection output must be a real directory");
  }
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  for (const [file, content] of documents) {
    const dest = path.join(output, file === "README.md" ? "index.md" : file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, file === "README.md" ? homepage : content);
  }
  return documents.size;
}

// Use Quartz’s actual rendered pages and offsets: aliases, folder pages and
// permalink collision fallbacks are resolved by Quartz, not reimplemented here.
export async function polishRenderedPage(html, { rootHomepage = false } = {}) {
  const { parse } = await load("parse5");
  const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
  const walk = (node, cb) => {
    cb(node);
    for (const child of node.childNodes ?? []) walk(child, cb);
  };
  const inspect = (source) => {
    const titles = [], articles = [], ids = new Map();
    let bodySlug;
    walk(parse(source, { sourceCodeLocationInfo: true }), (node) => {
      if (node.tagName === "body") bodySlug = attr(node, "data-slug");
      if (node.tagName === "h1" && attr(node, "data-quartz-component") === "ArticleTitle") titles.push(node);
      if (node.tagName === "article" && attr(node, "data-quartz-component") === "ContentPage") articles.push(node);
      const id = attr(node, "id");
      if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
    });
    return { titles, articles, ids, bodySlug };
  };
  const { titles, articles, ids, bodySlug } = inspect(html);
  if (articles.length === 0 || (rootHomepage && articles.length === 1 && titles.length === 0))
    return { html, note: false };
  if (titles.length !== 1 || articles.length !== 1) throw new Error("unexpected Quartz title or article structure");
  const [title] = titles;
  const [article] = articles;
  const elements = (node) => node.childNodes.filter((child) => child.tagName ||
    (child.nodeName === "#text" && child.value.trim()));
  const hasClass = (node, value) => (attr(node, "class") ?? "").split(/\s+/).includes(value);
  // Quartz Obsidian styling wraps the authored blocks. Never search past
  // the first block: a later H1 is a meaningful authored section.
  let first = elements(article)[0];
  if (first?.tagName === "div" && hasClass(first, "markdown-rendered")) first = elements(first)[0];
  if (first?.tagName === "div" && hasClass(first, "el-h1")) first = elements(first)[0];
  const text = (node) => node.nodeName === "#text" ? node.value :
    (attr(node, "aria-hidden") === "true" ? "" : (node.childNodes ?? []).map(text).join(""));
  if (rootHomepage) {
    // The homepage's authored README heading is the visible title. Quartz
    // falls back to the root slug for its extra ArticleTitle without frontmatter.
    if (!bodySlug || first?.tagName !== "h1" || !text(first).trim() ||
        text(title).trim() !== bodySlug || attr(title, "id")) return { html, note: false };
    const location = title.sourceCodeLocation;
    if (!location?.endTag || !first.sourceCodeLocation?.startTag || location.endOffset > first.sourceCodeLocation.startOffset)
      throw new Error("unsupported Quartz homepage title markup");
    const rewritten = html.slice(0, location.startOffset) + html.slice(location.endOffset);
    const checked = inspect(rewritten);
    if (checked.titles.length !== 0 || checked.articles.length !== 1 || checked.ids.size !== ids.size ||
        [...ids].some(([id, count]) => checked.ids.get(id) !== count))
      throw new Error("Quartz homepage title removal changed anchors");
    return { html: rewritten, note: false };
  }
  if (first?.tagName !== "h1") return { html, note: true };
  const authoredTitle = text(title).trim();
  // Pinned Quartz keeps the pre-SmartyPants title in data-heading even when
  // apostrophes, dashes, quotation marks, or ellipses render differently.
  if (text(first).trim() !== authoredTitle && attr(first, "data-heading")?.trim() !== authoredTitle)
    return { html, note: true };
  if (!first.sourceCodeLocation?.endTag || !title.sourceCodeLocation?.startTag || attr(title, "id"))
    throw new Error("unsupported Quartz title markup");
  // Only text plus Quartz's own generated decorations is redundant.
  // Authored formatting (especially strike-through), links and embeds carry
  // meaning that the native ArticleTitle's plain string cannot replace.
  const iconOnly = (node) => {
    const children = node.childNodes ?? [];
    if (children.length === 0) return true;
    const [icon] = children;
    return children.length === 1 && icon.tagName === "svg" &&
      (icon.childNodes ?? []).every((shape) =>
        shape.tagName === "path" && (shape.childNodes ?? []).length === 0);
  };
  const decoration = (node) =>
    (node.tagName === "span" && (hasClass(node, "heading-alias") ||
      (hasClass(node, "heading-collapse-indicator") && attr(node, "aria-hidden") === "true"))) ||
    (node.tagName === "a" && attr(node, "role") === "anchor" && attr(node, "aria-hidden") === "true");
  const generated = (node) => decoration(node) &&
    (node.tagName === "span" && hasClass(node, "heading-alias")
      ? (node.childNodes ?? []).length === 0 : iconOnly(node));
  const uncertain = elements(first).filter((node) => node.nodeName !== "#text" && !generated(node));
  if (uncertain.length > 0) {
    const unknownIcon = (node) => {
      const children = elements(node);
      return decoration(node) && children.length > 0 && children.every((child) => child.tagName === "svg");
    };
    // If the only difference is a new Quartz SVG decoration, stop instead
    // of silently publishing the duplicate. Unrelated authored markup stays.
    if (uncertain.every(unknownIcon)) throw new Error("unsupported Quartz heading decoration markup");
    return { html, note: true };
  }
  const fragments = [];
  walk(first, (node) => {
    const id = attr(node, "id");
    if (id) fragments.push(id);
  });
  const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  const { startOffset, endOffset } = first.sourceCodeLocation;
  const mainId = attr(first, "id");
  const aliases = fragments.filter((id, index) => id !== mainId || index !== 0);
  const anchors = aliases.map((id) => `<span id="${escape(id)}"></span>`).join("");
  let replaced = html.slice(0, startOffset) + anchors + html.slice(endOffset);
  // Keep the primary ID on a real heading so the Quartz TOC tracks it.
  if (mainId) {
    const offset = title.sourceCodeLocation.startTag.endOffset - 1;
    if (offset >= startOffset) throw new Error("unexpected Quartz title order");
    replaced = replaced.slice(0, offset) + ` id="${escape(mainId)}"` + replaced.slice(offset);
  }
  const checked = inspect(replaced);
  if (checked.titles.length !== 1 || checked.articles.length !== 1 || checked.ids.size !== ids.size ||
      [...ids].some(([id, count]) => checked.ids.get(id) !== count))
    throw new Error("Quartz title removal did not preserve heading fragments");
  return { html: replaced, note: true };
}

export async function polishRenderedTitles(out) {
  const changes = [];
  let notes = 0;
  for (const file of fs.readdirSync(out, { recursive: true }).filter((f) => f.endsWith(".html")).sort()) {
    const target = path.join(out, file);
    const html = fs.readFileSync(target, "utf8");
    try {
      const result = await polishRenderedPage(html, { rootHomepage: file === "index.html" });
      if (result.note) notes++;
      if (html !== result.html) changes.push([target, result.html]);
    } catch (error) { throw new Error(file + ": " + error.message); }
  }
  if (notes === 0) throw new Error("Quartz did not render any article pages");
  for (const [target, html] of changes) fs.writeFileSync(target, html);
  return changes.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length === 3 && process.argv[2] === "--polish-titles") {
    const count = await polishRenderedTitles(path.join(root, ".quartz-src", "public"));
    console.log("Quartz title and fragment check: PASS (" + count + " polished pages)");
  } else if (process.argv.length === 2) {
    const count = project(root, path.join(root, ".quartz-src", "content"));
    console.log("Knowledge validation and projection: PASS (" + count + " Markdown files)");
  } else {
    throw new Error("unknown projection argument");
  }
}
