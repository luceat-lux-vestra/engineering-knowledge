import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { inventory, project, removeRenderedDuplicate, validate } from "./project-knowledge.mjs";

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

test("rendered title suppression preserves exact Unicode, punctuation and alias fragments", async () => {
  const input = (h1, title) => '<h1 data-quartz-component="ArticleTitle">' + title +
    '</h1><article data-quartz-component="ContentPage"><div>' + h1 + '</div></article>';
  for (const [display, title, slug] of [["C++", "C++", "c"], ["가상 스레드", "가상 스레드", "가상-스레드"],
      ["Alpha &amp; Beta", "Alpha & Beta", "alpha--beta"]]) {
    const original = `<h1 id="${slug}"><span id="alias"></span>${display}</h1>`;
    const rest = `<h2 id="${slug}-1">Section</h2><a href="#${slug}">Original fragment</a><pre>keep code</pre>`;
    const output = await removeRenderedDuplicate(input(original + rest, display), title, true);
    assert.equal(output, input(`<span id="${slug}"></span><span id="alias"></span>` + rest, display));
  }
  const noHeading = input("<p>Body</p>", "Unmatched");
  assert.equal(await removeRenderedDuplicate(noHeading, "Unmatched", false), noHeading);
  const mismatch = input("<h1 id=\"different\">Different</h1>", "Unmatched");
  assert.equal(await removeRenderedDuplicate(mismatch, "Unmatched", false), mismatch);
  await assert.rejects(removeRenderedDuplicate(mismatch, "Unmatched", true), /expected redundant/);
  await assert.rejects(removeRenderedDuplicate(mismatch, "Missing", false), /unexpected Quartz article title/);
});
