import "server-only";
import {z} from "zod";
import type {PoolClient} from "pg";
import type {Onboarding,Preferences} from "../account-types.ts";
import type {SessionUser} from "./auth.ts";
import {userTransaction} from "./db.ts";
import {HttpError} from "./http.ts";
export const preferencesSchema=z.strictObject({expectedRevision:z.number().int().nonnegative(),useMemory:z.boolean().optional(),useSummaries:z.boolean().optional(),onboardingDismissed:z.boolean().optional()}).refine(value=>Object.keys(value).length>1);
export async function accountControls(db:PoolClient,lock=false):Promise<{preferences:Preferences;onboarding:Onboarding}> {
  const row=(await db.query("SELECT * FROM app.user_preferences WHERE owner_id=app.actor_id()"+(lock?" FOR UPDATE":""))).rows[0];
  if(!row)throw new HttpError(401,"Your workspace is unavailable. Please sign in again.");
  const iso=(value:Date|null)=>value?new Date(value).toISOString():null;
  return {preferences:{useMemory:row.use_memory,useSummaries:row.use_summaries,onboardingDismissed:row.onboarding_dismissed,revision:row.revision,contextRevision:row.context_revision},onboarding:{firstChatAt:iso(row.first_chat_at),memoryReviewedAt:iso(row.memory_reviewed_at),recallAt:iso(row.recall_at),memoryId:row.onboarding_memory_id}};
}
export async function updatePreferences(user:SessionUser,input:z.infer<typeof preferencesSchema>) {
  await userTransaction(user,async db=>{
    await db.query("SELECT pg_advisory_xact_lock(726431002)");
    const {preferences:old}=await accountControls(db,true);
    if(old.revision!==input.expectedRevision)throw new HttpError(409,"Settings changed in another window. Refresh before saving.");
    const memory=input.useMemory??old.useMemory,summaries=input.useSummaries??old.useSummaries;
    const changed=memory!==old.useMemory||summaries!==old.useSummaries;
    await db.query(`UPDATE app.user_preferences SET use_memory=$2,use_summaries=$3,onboarding_dismissed=$4,revision=revision+1,
      context_revision=context_revision+$5,updated_at=now() WHERE owner_id=$1`,[user.id,memory,summaries,input.onboardingDismissed??old.onboardingDismissed,changed?1:0]);
    if(!summaries)await db.query("DELETE FROM app.conversation_summaries");
  });
}
export async function recordReviewedMemory(db:PoolClient,user:SessionUser,id:string) {
  await db.query(`UPDATE app.user_preferences SET memory_reviewed_at=coalesce(memory_reviewed_at,now()),
    onboarding_memory_id=CASE WHEN EXISTS(SELECT 1 FROM app.memories old WHERE old.id=onboarding_memory_id AND old.status='confirmed') THEN onboarding_memory_id ELSE $2 END
    WHERE owner_id=$1 AND EXISTS(SELECT 1 FROM app.memories m JOIN app.memory_versions v ON v.memory_id=m.id AND v.version=m.current_version
      WHERE m.id=$2 AND m.owner_id=$1 AND m.status='confirmed' AND (m.source_turn_id IS NOT NULL OR v.source_turn_id IS NOT NULL))`,[user.id,id]);
}
