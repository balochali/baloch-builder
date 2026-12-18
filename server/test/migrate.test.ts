import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { migrationChecksums } from "../src/migrate";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
it("gives the same checksum for LF and CRLF copies of a migration", () => {
  const lf = "CREATE TABLE a(id int);\nCREATE TABLE b(id int);\n";
  const crlf = lf.replace(/\n/g, "\r\n");
  expect(migrationChecksums(crlf).normalized).toBe(migrationChecksums(lf).normalized);
  // Databases made before the rule stored the raw hash of either copy.
  for (const stored of [sha(lf), sha(crlf)]) {
    expect(migrationChecksums(lf).accepted.has(stored)).toBe(true);
    expect(migrationChecksums(crlf).accepted.has(stored)).toBe(true);
  }
});
it("still notices a real change in a migration", () => {
  const before = "CREATE TABLE a(id int);\n";
  const after = "CREATE TABLE a(id bigint);\n";
  expect(migrationChecksums(after).accepted.has(sha(before))).toBe(false);
});
