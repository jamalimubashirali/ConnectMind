import "server-only";
import { createHash } from "node:crypto";
import type { ContextFact } from "../preview-model.ts";
import type { Workspace } from "../workspace-types.ts";
import type { SourceDependency } from "../conversation-types.ts";
export type CachedSource = { memory_id: string; version: number; content_hash: string; grant_id: string | null };
export const contentHash = (text: string) => createHash("sha256").update(text).digest("hex");
export function sourceGrant(w: Workspace, fact: ContextFact) {
  return fact.shared ? w.state.grants.find(g => g.memoryId === fact.id && g.ownerId === fact.ownerId && g.recipientId === w.viewer.id && g.version === fact.version && g.active) ?? null : null;
}
export function factSignature(w: Workspace, fact: ContextFact) {
  const grant = sourceGrant(w, fact);
  return JSON.stringify([fact.ownerId, fact.id, fact.version, fact.text, grant?.id, grant?.expiresAt]);
}
export function sourceDependency(w: Workspace, fact: ContextFact): SourceDependency {
  const grant = sourceGrant(w, fact);
  return { memoryId: fact.id, ownerId: fact.ownerId, version: fact.version, contentHash: contentHash(fact.text), grantId: grant?.id ?? null, expiresAt: grant?.expiresAt ?? null };
}
export function cacheMatcher(w: Workspace, facts: ContextFact[]) {
  const sources = new Map(facts.map(f => [f.id, { fact: f, hash: contentHash(f.text), grant: sourceGrant(w, f)?.id ?? null }]));
  return (row: CachedSource) => { const source = sources.get(row.memory_id); return !!source && row.version === source.fact.version && row.content_hash === source.hash && row.grant_id === source.grant; };
}
