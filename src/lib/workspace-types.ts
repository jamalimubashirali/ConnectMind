import type { Category, Person, State } from "./preview-model.ts";
import type { AiSettings } from "./ai/openrouter.ts";
import type {Onboarding,Preferences} from "./account-types.ts";
export type Workspace = {
  viewer: Person;
  people: Record<string, Person>;
  state: State;
  sharingRevisions: Record<string, number>;
  localEmail: boolean;
  ai: AiSettings & { rerankAvailable?: boolean };
  preferences: Preferences;
  onboarding: Onboarding;
};
export type WorkspaceAction =
  | { type: "memory.add"; text: string; category: Category }
  | { type: "memory.update"; id: string; text: string; expectedVersion: number; confirm?: boolean; category?: Category }
  | { type: "memory.confirm"; id: string; expectedVersion: number }
  | { type: "memory.archive"; id: string }
  | { type: "memory.mergeSuggestion"; suggestionId: string; targetId: string; expectedSuggestionVersion: number; expectedTargetVersion: number; text: string }
  | { type: "sharing.publish"; recipientId: string; selections: { memoryId: string; version: number }[]; days: number; expectedRevision: number }
  | { type: "sharing.revoke"; recipientId: string }
  | { type: "connection.disconnect"; id: string }
  | { type: "invitation.create"; email: string; relationship: string };

