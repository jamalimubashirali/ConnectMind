import type { Category, Memory } from "./preview-model.ts";
import { current } from "./preview-model.ts";
export type MemoryMatch = { memory: Memory; score: number; kind: "duplicate" | "details" | "related" };
const ignored = new Set(["i", "am", "is", "are", "the", "a", "an", "my", "me", "and", "to", "of", "in", "for", "on", "with", "that", "it", "have", "has", "do", "does"]);
export const normalizedMemory = (text: string) => text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
const tokens = (text: string) => new Set(normalizedMemory(text).split(" ").filter(word => word && !ignored.has(word)));
export function relatedMemories(text: string, category: Category, memories: Memory[], ownerId: string): MemoryMatch[] {
  const normalized = normalizedMemory(text), words = tokens(text);
  if (!normalized) return [];
  return memories.filter(memory => memory.ownerId === ownerId && memory.status === "confirmed").map(memory => {
    const existing = current(memory).text, other = tokens(existing);
    const duplicate = normalized === normalizedMemory(existing);
    const shared = [...words].filter(word => other.has(word)).length;
    const score = duplicate ? 1 : (2 * shared / Math.max(1, words.size + other.size)) * (memory.category === category ? 1 : 0.8);
    const numbers = (value: string) => [...value.matchAll(/\b\d+(?:\.\d+)?\b/g)].map(match => match[0]).sort().join(",");
    const negated = (value: string) => /\b(?:not|never|no|cannot|can't|don't|doesn't)\b/i.test(value);
    const changed = numbers(text) !== numbers(existing) || negated(text) !== negated(existing);
    return { memory, score, kind: duplicate ? "duplicate" as const : changed ? "details" as const : "related" as const };
  }).filter(match => match.score >= 0.45).sort((a, b) => b.score - a.score).slice(0, 3);
}
