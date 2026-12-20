import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { inventory, project, projectNote, validate, verifyProjectedTitles } from "./project-knowledge.mjs";

const fm = (title, date = "2026-11-17T00:20:07+09:00") =>
  `---\ntitle: "${title}"\ndate: "${date}"\n---\n\n`;

const notes = (body) => new Map([
  ["README.md", "# Knowledge\n\n[Alpha](concepts/alpha.md)"],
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
test("projection only uses validated inventory; invalid input leaves output intact", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "ek-projection-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const dir of ["concepts", "patterns", "systems", "docs"]) fs.mkdirSync(path.join(repo, dir));
  for (const [file, content] of notes("[Beta](../patterns/beta.md)")) fs.writeFileSync(path.join(repo, file), content);
  fs.writeFileSync(path.join(repo, "docs", "not-public.md"), "not in projection");
  const output = path.join(repo, "generated");
  assert.equal(project(repo, output), 3);
  assert.equal(fs.readFileSync(path.join(output, "index.md"), "utf8"), notes("").get("README.md"));
  assert.equal(fs.existsSync(path.join(output, "docs")), false);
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

test("Quartz projection replaces only the redundant first plain H1 with its fragment", () => {
  const source = fm("Alpha Example") + "# Alpha Example\n\n## Details\n\n[Top](#alpha-example)\n";
  assert.equal(projectNote(source), source.replace("# Alpha Example", '<span id="alpha-example"></span>'));
  assert.equal(projectNote(fm("Alpha") + "Alpha\n=====\n\nContent"), fm("Alpha") + '<span id="alpha"></span>\n\nContent');
  for (const body of ["Body only", "## Alpha", "# Different", "Intro\n\n# Alpha",
    "# **Alpha**", "# [Alpha](https://example.com)", "# Alpha\n\n## Alpha",
    "# Alpha\n\n<table></table>"]) {
    const authored = fm("Alpha") + body;
    assert.equal(projectNote(authored), authored);
  }
});

test("distinct heading prefix is retained and block boundaries survive", () => {
  const cases = [
    ["\n[b]: /destination\n\n[Link][b]", "\n\n[b]: /destination\n\n[Link][b]"],
    ["\n    code", "\n\n    code"],
    ["\r\n    code", "\r\n\r\n    code"],
    ["\n## Alpha Examples", "\n\n## Alpha Examples"],
    ["\n \t\n    code", "\n \t\n    code"],
  ];
  for (const [tail, expected] of cases) {
    assert.equal(projectNote(fm("Alpha") + "# Alpha" + tail), fm("Alpha") + '<span id="alpha"></span>' + expected);
  }
});

test("HTML title verification rejects duplicate titles and missing anchors", async (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "ek-rendered-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  fs.mkdirSync(path.join(out, "concepts"));
  const file = path.join(out, "concepts", "alpha.html");
  const authored = (source) => new Map([["concepts/alpha.md", fm("Alpha") + source]]);
  const title = '<h1 class="article-title">Alpha</h1>';
  fs.writeFileSync(file, title + '<span id="alpha"></span>');
  assert.equal(await verifyProjectedTitles(authored("# Alpha"), out), 1);
  fs.writeFileSync(file, title);
  await assert.rejects(verifyProjectedTitles(authored("# Alpha"), out), /original heading fragment/);
  assert.equal(await verifyProjectedTitles(authored("No authored H1"), out), 1);
  fs.writeFileSync(file, title + '<h1 id="alpha"><em>Alpha</em></h1>');
  await assert.rejects(verifyProjectedTitles(authored("# *Alpha*"), out), /one article title/);
});
