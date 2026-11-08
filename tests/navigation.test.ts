import test from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "../src/lib/navigation.ts";
test("authentication returns only to a local path", () => {
  assert.equal(safeNext("/connections/accept?token=example"), "/connections/accept?token=example");
  for (const path of [undefined, "https://other.example", "//other.example", "/\\other.example", "/\n/other.example"]) { assert.equal(safeNext(path), "/"); }
});
