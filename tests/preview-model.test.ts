import test from "node:test";
import assert from "node:assert/strict";
import {
  createSeed,
  accessibleFacts,
  updateMemory,
  publishSharing,
  revokeAccess,
  confirmMemory,
  archiveMemory,
} from "../src/lib/preview-model.ts";

test("connection alone gives no access to private facts or pending suggestions", () => {
  const state = createSeed();
  const allowed = accessibleFacts(state, "ahmed");
  assert.equal(
    allowed.some((f) => f.id === "private"),
    false
  );
  assert.equal(
    allowed.some((f) => f.id === "suggestion-research"),
    false
  );
  assert.equal(
    allowed.some((f) => f.id === "education"),
    true
  );
});
test("private edits do not change the recipient's approved version until publication", () => {
  let state = createSeed();
  const oldText = accessibleFacts(state, "ahmed").find(
    (f) => f.id === "goals"
  )!.text;
  state = updateMemory(
    state,
    "mubashir",
    "goals",
    "I’m pursuing an industry role instead of graduate research."
  );
  assert.equal(
    accessibleFacts(state, "ahmed").find((f) => f.id === "goals")!.text,
    oldText
  );
  state = publishSharing(state, "mubashir", "ahmed", ["goals"], 30);
  assert.match(
    accessibleFacts(state, "ahmed").find((f) => f.id === "goals")!.text,
    /industry role/
  );
  assert.equal(
    accessibleFacts(state, "ahmed").find((f) => f.id === "goals")!.version,
    2
  );
});
test("revocation removes future shared context while preserving the recipient's own memory", () => {
  const state = revokeAccess(createSeed(), "mubashir", "ahmed");
  const allowed = accessibleFacts(state, "ahmed");
  assert.equal(
    allowed.some((f) => f.ownerId === "mubashir"),
    false
  );
  assert.equal(
    allowed.some((f) => f.ownerId === "ahmed"),
    true
  );
});
test("sharing is non-transitive and a connection cannot be invented by publishing", () => {
  let state = createSeed();
  state = publishSharing(state, "ahmed", "sara", ["father-goal"], 30);
  assert.equal(
    accessibleFacts(state, "sara").some((f) => f.ownerId === "ahmed"),
    false
  );
  assert.equal(
    accessibleFacts(state, "ahmed").some((f) => f.ownerId === "sara"),
    false
  );
});
test("expired grants, removed memories and disconnected accounts cannot supply context", () => {
  const now = Date.now();
  const initial = createSeed(now);
  assert.equal(
    accessibleFacts(initial, "ahmed", now + 31 * 86400000).some(
      (f) => f.shared
    ),
    false
  );
  const archived = archiveMemory(initial, "mubashir", "education");
  assert.equal(
    accessibleFacts(archived, "ahmed").some((f) => f.id === "education"),
    false
  );
  const disconnected = {
    ...initial,
    connections: initial.connections.map((c) => ({
      ...c,
      status: "disconnected" as const,
    })),
  };
  assert.equal(
    accessibleFacts(disconnected, "ahmed").some((f) => f.shared),
    false
  );
});
test("confirmation stays private and another account cannot modify or publish a foreign fact", () => {
  let state = createSeed();
  state = confirmMemory(state, "mubashir", "suggestion-research");
  assert.equal(
    accessibleFacts(state, "mubashir").some(
      (f) => f.id === "suggestion-research"
    ),
    true
  );
  assert.equal(
    accessibleFacts(state, "ahmed").some((f) => f.id === "suggestion-research"),
    false
  );
  const unchanged = updateMemory(state, "ahmed", "education", "Forged text");
  assert.deepEqual(unchanged, state);
  state = publishSharing(state, "ahmed", "mubashir", ["education"], 30);
  assert.equal(
    state.grants.some(
      (g) => g.ownerId === "ahmed" && g.memoryId === "education"
    ),
    false
  );
});
