import test from "node:test";
import assert from "node:assert/strict";
import { readAuditReport } from "./verify-quartz-install.mjs";

const audit = (status, stdout, extra = {}) => ({ status, stdout,
  stderr: "\u001b[1mbun audit \u001b[2mv1.3.14 (0d9b296a)\u001b[0m\n", ...extra });
const low = { id: 123, severity: "low", url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc" };
test("explicit clean report and low advisory both remain visible results", () => {
  assert.deepEqual(readAuditReport(audit(0, "{}")), []);
  assert.deepEqual(readAuditReport(audit(1, JSON.stringify({"@sample/pkg": [low]}))),
    [{ name: "@sample/pkg", id: 123, severity: "low", link: low.url }]);
});
test("missing tool, endpoint failure, malformed report or mismatched status fail closed", () => {
  for (const value of [
    audit(1, ""), audit(0, "", {stderr: ""}), audit(1, "{}"), audit(0, JSON.stringify({pkg:[low]})),
    audit(1, '{"error":"registry unavailable"}'), audit(1, '{"pkg":[]}'),
    audit(1, '{"pkg":[{"id":1,"severity":"unknown"}]}'), audit(1, "not-json"),
    audit(0, "{}", {error: new Error("ENOENT")}), audit(null, "", {signal: "SIGTERM"}),
    audit(0, "{}", {stderr: "warning: packages skipped\n"}),
  ]) assert.throws(() => readAuditReport(value));
});
