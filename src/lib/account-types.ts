export type Preferences = { useMemory: boolean; useSummaries: boolean; onboardingDismissed: boolean; revision: number; contextRevision: number };
export type Onboarding = { firstChatAt: string | null; memoryReviewedAt: string | null; recallAt: string | null; memoryId: string | null };
export const DEFAULT_PREFERENCES: Preferences = { useMemory: true, useSummaries: true, onboardingDismissed: false, revision: 0, contextRevision: 0 };
