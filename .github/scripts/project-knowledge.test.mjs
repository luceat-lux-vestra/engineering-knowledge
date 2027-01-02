import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { inventory, project, polishRenderedPage, polishRenderedTitles, validate } from "./project-knowledge.mjs";

const fm = (title, date = "2026-11-17T00:20:07+09:00") =>
  `---\ntitle: "${title}"\ndate: "${date}"\n---\n\n`;

const notes = (body) => new Map([
  ["README.md", "# Knowledge\n\n[![Badge](https://example.com/badge)](https://example.com/)\n\nA **public** knowledge directory.\n\n[Alpha](concepts/alpha.md)\n[Beta](patterns/beta.md)"],
  ["concepts/alpha.md", fm("Alpha") + "# Alpha\n\n" + body],
  ["patterns/beta.md", fm("Beta", "2026-11-18T09:24:38+09:00") + "# Beta\n"],
]);

test("real Markdown links, references, code examples and Related links", () => {
  validate(notes("[Beta][b]\n\n[b]: ../patterns/beta.md\n\n```md\n[example](missing.md)\n```\n\n## Related\n\n- [Beta](../patterns/beta.md)"));
  validate(notes("[external](https://example.org)\n\n## Related\n\n- Not yet a note"));
});
test("broken, nonpublished and nonportable links fail", () => {
  for (const url of ["missing.md", "../site/README.md", "../README.md", "/patterns/beta.md",
    "../../outside.md", "../patterns", "%ZZ", "file:///tmp/file", "%2Fpatterns/beta.md"]) {
    assert.throws(() => validate(notes("[bad](" + url + ")")), /link|URI/i);
  }
  assert.throws(() => validate(notes("[bad][ref]\n\n[ref]: missing.md")), /broken/);
  assert.throws(() => validate(notes("[[Beta]]")), /wiki/);
});
test("Related section after blank lines does not hide existing titles", () => {
  assert.throws(() => validate(notes("## Related\n\n- Unknown\n- Beta\n\n## Sources\n")), /Related item "Beta"/);
  assert.throws(() => validate(notes("## Related\n\n- [Beta](alpha.md)")), /Related item "Beta"/);
});
test("every published knowledge note appears as a real README link", () => {
  const missing = notes("ok");
  missing.set("README.md", "# Knowledge\n\nDescription.\n\n[Alpha](concepts/alpha.md)\n\n```md\n[Beta](patterns/beta.md)\n```");
  assert.throws(() => validate(missing), /README.*catalogue.*patterns\/beta\.md/);
  missing.set("README.md", "# Knowledge\n\nDescription.\n\n[Alpha](concepts/alpha.md)\n[Beta][b]\n\n[b]: patterns/beta.md");
  assert.doesNotThrow(() => validate(missing));
});

test("projection only uses validated inventory; invalid input leaves output intact", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "ek-projection-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const dir of ["concepts", "patterns", "systems", "docs"]) fs.mkdirSync(path.join(repo, dir));
  for (const [file, content] of notes("[Beta](../patterns/beta.md)")) fs.writeFileSync(path.join(repo, file), content);
  fs.writeFileSync(path.join(repo, "docs", "not-public.md"), "not in projection");
  const output = path.join(repo, "generated");
  assert.equal(project(repo, output), 3);
  assert.equal(fs.readFileSync(path.join(output, "index.md"), "utf8"),
    '---\ntitle: "Knowledge"\ndescription: "A public knowledge directory."\n---\n\n' + notes("").get("README.md"));
  assert.equal(fs.existsSync(path.join(output, "docs")), false);
  const goodHome = fs.readFileSync(path.join(output, "index.md"), "utf8");
  fs.writeFileSync(path.join(repo, "README.md"), notes("").get("README.md").replace("# Knowledge", "## Knowledge"));
  assert.throws(() => project(repo, output), /README.*H1/);
  assert.equal(fs.readFileSync(path.join(output, "index.md"), "utf8"), goodHome);
  fs.writeFileSync(path.join(repo, "README.md"), notes("").get("README.md"));
  fs.writeFileSync(path.join(repo, "concepts", "alpha.md"), fm("Alpha") + "# Alpha\n\n[bad](missing.md)");
  assert.throws(() => project(repo, output), /broken/);
  assert.equal(fs.existsSync(path.join(output, "index.md")), true);
  fs.writeFileSync(path.join(repo, "concepts", "unexpected.txt"), "unreviewed");
  assert.throws(() => inventory(repo), /expected Markdown/);
  fs.rmSync(path.join(repo, "concepts", "unexpected.txt"));
  fs.symlinkSync(path.join(repo, "docs", "not-public.md"), path.join(repo, "concepts", "leak.md"));
  assert.throws(() => inventory(repo), /symlink/);
});

test("frontmatter title and ISO 8601 timestamp date are required on knowledge notes", () => {
  const missing = notes("ok");
  missing.set("concepts/alpha.md", "# Alpha\n\nok");
  assert.throws(() => validate(missing), /missing required YAML frontmatter/);

  const slugTitle = notes("ok");
  slugTitle.set("concepts/alpha.md", fm("alpha") + "# Alpha\n\nok");
  assert.throws(() => validate(slugTitle), /frontmatter title must not equal slug/);

  const commentOnlyTitle = notes("ok");
  commentOnlyTitle.set("concepts/alpha.md", "---\ntitle: # editorial note\ndate: \"2026-11-17T00:20:07+09:00\"\n---\n\n# Alpha\n\nok");
  assert.throws(() => validate(commentOnlyTitle), /missing required frontmatter title/);

  const slugWithComment = notes("ok");
  slugWithComment.set("concepts/alpha.md", "---\ntitle: alpha # temporary\ndate: \"2026-11-17T00:20:07+09:00\"\n---\n\n# Alpha\n\nok");
  assert.throws(() => validate(slugWithComment), /frontmatter title must not equal slug/);

  const validWithInlineComment = notes("ok");
  validWithInlineComment.set(
    "concepts/alpha.md",
    "---\ntitle: \"Alpha #1\" # heading note\ndate: \"2026-11-17T00:20:07+09:00\" # creation\n---\n\n# Alpha\n\nok"
  );
  assert.doesNotThrow(() => validate(validWithInlineComment));

  const dateOnly = notes("ok");
  dateOnly.set("concepts/alpha.md", fm("Alpha", "2026-11-17") + "# Alpha\n\nok");
  assert.throws(() => validate(dateOnly), /frontmatter date must be an ISO 8601 timestamp with timezone/);

  for (const badOffset of ["2026-11-17T00:20:07+25:00", "2026-11-17T00:20:07+12:75", "2026-11-17T00:20:07+09:00 "]) {
    const invalidOffset = notes("ok");
    invalidOffset.set("concepts/alpha.md", fm("Alpha", badOffset) + "# Alpha\n\nok");
    assert.throws(() => validate(invalidOffset), /frontmatter date must be an ISO 8601 timestamp with timezone/);
  }

  for (const forbidden of ["published: false", 'publishDate: "2026-11-17"']) {
    const withForbidden = notes("ok");
    withForbidden.set(
      "concepts/alpha.md",
      `---\ntitle: "Alpha"\ndate: "2026-11-17T00:20:07+09:00"\n${forbidden}\n---\n\n# Alpha\n\nok`
    );
    assert.throws(() => validate(withForbidden), /use frontmatter date instead of published\/publishDate/);
  }
});

const article = (body, title, id = "") =>
  `<h1 data-quartz-component="ArticleTitle"${id ? ` id="${id}"` : ""}>${title}</h1>` +
  `<article data-quartz-component="ContentPage"><div class="markdown-rendered">${body}</div></article>`;

test("deduplication preserves TOC heading targets, aliases and surrounding bytes", async () => {
  for (const [title, slug] of [["C++", "c"], ["가상 스레드", "가상-스레드"], ["Alpha &amp; Beta", "alpha--beta"]]) {
    const tail = `<h2 id="${slug}-1">Section</h2><a href="#${slug}">Original fragment</a><pre>keep code</pre>`;
    const before = article(`<div class="el-h1"><h1 id="${slug}"><span class="heading-alias" id="alias"></span>${title}</h1></div>` + tail, title);
    const result = await polishRenderedPage(before);
    assert.equal(result.html, article('<div class="el-h1"><span id="alias"></span></div>' + tail, title, slug));
  }
  for (const body of ["<p>Body</p>", "<h1>Other title</h1>", "<p>Intro</p><h1>Alpha</h1>",
    '<h1><em>Alpha</em></h1>', '<h1><del>Alpha</del></h1>', '<h1><code>Alpha</code></h1>',
    '<h1><a href="https://example.com">Alpha</a></h1>']) {
    const original = article(body, "Alpha");
    assert.equal((await polishRenderedPage(original)).html, original);
  }
  await assert.rejects(polishRenderedPage('<article data-quartz-component="ContentPage"></article>'), /unexpected Quartz title/);
});

test("rendered output processing skips folder layouts, alias redirects, home and RSS", async (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "ek-rendered-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  fs.mkdirSync(path.join(out, "guides"));
  const originals = {
    "index.html": article('<h1 id="alpha">Alpha</h1>', "Alpha"),
    "folder.html": '<div data-quartz-component="FolderPage"><article><h1>Folder</h1></article></div>',
    "alias.html": '<link rel="canonical" href="/guides/custom">',
    "index.xml": "<rss>unchanged</rss>",
    "guides/custom.html": article('<h1 id="alpha">Alpha</h1>', "Alpha"),
  };
  for (const [file, content] of Object.entries(originals)) fs.writeFileSync(path.join(out, file), content);
  assert.equal(await polishRenderedTitles(out), 1);
  for (const [file, content] of Object.entries(originals))
    assert.equal(fs.readFileSync(path.join(out, file), "utf8"),
      file === "guides/custom.html" ? article("", "Alpha", "alpha") : content);
});

test("root homepage preserves authored H1, anchor, and metadata instead of the generated slug", async () => {
  const title = '<h1 data-quartz-component="ArticleTitle">index</h1>';
  const before = '<html><head><title>index · EK</title><link rel="canonical" href="https://ek.ox0.uk/"></head>' +
    '<body data-slug="index">' + title + '<article data-quartz-component="ContentPage">' +
    '<h1 id="engineering-knowledge">engineering-knowledge</h1><p>Public README.</p></article></body></html>';
  const polished = before.replace(title, "");
  assert.equal((await polishRenderedPage(before, { rootHomepage: true })).html, polished);
  assert.equal((await polishRenderedPage(polished, { rootHomepage: true })).html, polished);
  assert.equal((await polishRenderedPage(before)).html, before);
  const custom = before.replace(">index</h1>", ">Curated title</h1>");
  assert.equal((await polishRenderedPage(custom, { rootHomepage: true })).html, custom);
  const anchored = before.replace('data-quartz-component="ArticleTitle"', 'data-quartz-component="ArticleTitle" id="other"');
  assert.equal((await polishRenderedPage(anchored, { rootHomepage: true })).html, anchored);
});

test("smart punctuation does not hide an otherwise plain duplicate title", async () => {
  const title = "It's simple -- &quot;really&quot;...";
  const heading = 'It’s simple — “really”…';
  const source = '<h1 data-quartz-component="ArticleTitle">' + title + '</h1>' +
    '<article data-quartz-component="ContentPage"><h1 id="simple" data-heading="' + title + '">' +
    heading + '</h1></article>';
  const { html } = await polishRenderedPage(source);
  assert.match(html, /<h1 data-quartz-component="ArticleTitle" id="simple">/);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  const authoredMarkup = source.replace(heading, '<del>' + heading + '</del>');
  assert.equal((await polishRenderedPage(authoredMarkup)).html, authoredMarkup);
  const differentTitle = source.replace('data-heading="' + title, 'data-heading="Different section');
  assert.equal((await polishRenderedPage(differentTitle)).html, differentTitle);
});

test("decoration-shaped wrappers cannot erase authored formatting", async () => {
  for (const decoration of [
    '<span class="heading-alias"><em>Alpha</em></span>',
    '<span class="heading-collapse-indicator" aria-hidden="true"><em>Alpha</em></span>',
    '<a role="anchor" aria-hidden="true" href="#alpha"><em>Alpha</em></a>',
  ]) {
    // aria-hidden omits the wrapper text from the visible comparison;
    // use the pinned renderer's pre-render value to reach classification.
    const original = article('<h1 id="alpha" data-heading="Alpha">' + decoration + '</h1>', "Alpha");
    assert.equal((await polishRenderedPage(original)).html, original);
  }
  const svg = '<svg viewBox="0 0 24 24"><path d="M2 2L4 4"></path></svg>';
  const original = article(
    '<h1 id="alpha"><span class="heading-alias" id="alternate"></span>' +
    '<span class="heading-collapse-indicator" aria-hidden="true">' + svg + '</span>' +
    'Alpha<a role="anchor" aria-hidden="true" href="#alpha">' + svg + '</a></h1>', "Alpha");
  assert.equal((await polishRenderedPage(original)).html, article('<span id="alternate"></span>', "Alpha", "alpha"));
});

test("unknown SVG shapes in exclusively Quartz decoration wrappers fail closed", async (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "ek-quartz-future-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const good = article('<h1 id="alpha">Alpha</h1>', "Alpha");
  const unknown = '<svg viewBox="0 0 24 24"><title>link</title><circle r="4"></circle></svg>';
  const known = '<svg viewBox="0 0 24 24"><path d="M2 2L4 4"></path></svg>';
  for (const decoration of [
    '<span class="heading-alias">' + unknown + '</span>',
    '<span class="heading-collapse-indicator" aria-hidden="true">' + unknown + '</span>',
    '<a role="anchor" aria-hidden="true" href="#alpha">' + unknown + '</a>',
    '<a role="anchor" aria-hidden="true" href="#alpha">' + known + known + '</a>',
  ]) {
    const future = article('<h1 id="alpha" data-heading="Alpha">Alpha' + decoration + '</h1>', "Alpha");
    fs.writeFileSync(path.join(out, "a-known.html"), good);
    fs.writeFileSync(path.join(out, "z-unknown.html"), future);
    await assert.rejects(polishRenderedTitles(out), /z-unknown.html: unsupported Quartz heading decoration markup/);
    assert.equal(fs.readFileSync(path.join(out, "a-known.html"), "utf8"), good);
    assert.equal(fs.readFileSync(path.join(out, "z-unknown.html"), "utf8"), future);
    const formatted = future.replace(">Alpha" + decoration, "><del>Alpha</del>" + decoration);
    assert.equal((await polishRenderedPage(formatted)).html, formatted);
  }
  const mixed = article('<h1 id="alpha" data-heading="Alpha">Alpha' +
    '<a role="anchor" aria-hidden="true" href="#alpha">' + known +
    '<em>Authored</em>' + unknown + '</a></h1>', "Alpha");
  assert.equal((await polishRenderedPage(mixed)).html, mixed);
});
