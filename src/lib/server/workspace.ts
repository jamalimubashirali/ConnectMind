import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { CATEGORIES, accessibleFacts } from "../preview-model.ts";
import type { Memory, Person, State } from "../preview-model.ts";
import type { Workspace, WorkspaceAction } from "../workspace-types.ts";
import { applicationOrigin, sendLocalMail } from "../auth-config.ts";
import type { SessionUser } from "./auth.ts";
import { userTransaction } from "./db.ts";
import { HttpError } from "./http.ts";
import { aiSettings } from "../ai/openrouter.ts";
import { retrievalSettings } from "../ai/retrieval.ts";
import { accountControls,recordReviewedMemory } from "./preferences.ts";

const uuid = z.uuid();
const version = z.number().int().positive();
const text = z.string().trim().min(1).max(2000);
export const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("memory.add"), text, category: z.enum(CATEGORIES) }),
  z.strictObject({ type: z.literal("memory.update"), id: uuid, text, expectedVersion: version, confirm: z.boolean().optional(), category: z.enum(CATEGORIES).optional() }),
  z.strictObject({ type: z.literal("memory.confirm"), id: uuid, expectedVersion: version }),
  z.strictObject({ type: z.literal("memory.archive"), id: uuid }),
  z.strictObject({ type: z.literal("memory.mergeSuggestion"), suggestionId: uuid, targetId: uuid, expectedSuggestionVersion: version, expectedTargetVersion: version, text }),
  z.strictObject({ type: z.literal("sharing.publish"), recipientId: uuid, selections: z.array(z.strictObject({ memoryId: uuid, version })).max(100).refine(a => new Set(a.map(s => s.memoryId)).size === a.length), days: z.union([z.literal(7), z.literal(30), z.literal(90)]), expectedRevision: z.number().int().nonnegative() }),
  z.strictObject({ type: z.literal("sharing.revoke"), recipientId: uuid }),
  z.strictObject({ type: z.literal("connection.disconnect"), id: uuid }),
  z.strictObject({ type: z.literal("invitation.create"), email: z.email().max(254).transform(s => s.toLowerCase()), relationship: z.enum(["Friend", "Father", "Mother", "Son", "Daughter", "Child", "Parent", "Mentor", "Mentee", "Colleague", "Other"]) }),
]);
export const querySchema = z.strictObject({ question: text, scope: z.union([uuid, z.literal("all")]), mode: z.enum(["answer", "context"]).default("answer"), requestId: uuid.optional(), rerank: z.boolean().default(true) });
export const suggestionsSchema = z.union([z.strictObject({ message: text, requestId: uuid }), z.strictObject({ messageId: uuid, requestId: uuid })]);
export const invitationSchema = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) });
const iso = (d: Date | string) => new Date(d).toISOString();
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
function person(row: { id: string; display_name: string; avatar_color: string }): Person {
  const name = row.display_name;
  return { id: row.id, name, shortName: name.split(/\s+/)[0], initials: name.split(/\s+/).slice(0, 2).map(n => n[0]).join("").toUpperCase(), color: row.avatar_color, role: "Connection" };
}
export async function workspace(user: SessionUser): Promise<Workspace> {
  return userTransaction(user, async db => {
    // These queries use the runtime role and RLS. Private source rows never join through a received grant.
    const profiles = await db.query("SELECT id,display_name,avatar_color FROM app.profiles");
    const people: Record<string, Person> = Object.fromEntries(profiles.rows.map(p => [p.id, person(p)]));
    const connections = await db.query("SELECT id,user_a,user_b,label_a_to_b,label_b_to_a,status FROM app.connections WHERE status='accepted'");
    const memories = await db.query(`SELECT m.id,m.owner_id,m.category,m.status,m.source_label,
      CASE WHEN cv.reviewed_source THEN cv.source_evidence ELSE m.suggestion_evidence END AS suggestion_evidence,
      CASE WHEN cv.reviewed_source THEN cv.source_turn_id ELSE m.source_turn_id END AS source_turn_id,
      (SELECT t.conversation_id FROM app.conversation_turns t WHERE t.id=CASE WHEN cv.reviewed_source THEN cv.source_turn_id ELSE m.source_turn_id END) AS source_conversation_id,
      json_agg(json_build_object('number',v.version,'text',v.body,'createdAt',v.created_at) ORDER BY v.version) AS versions
      FROM app.memories m JOIN app.memory_versions v ON v.memory_id=m.id JOIN app.memory_versions cv ON cv.memory_id=m.id AND cv.version=m.current_version
      WHERE m.status<>'archived' GROUP BY m.id,cv.memory_id,cv.version ORDER BY m.updated_at DESC`);
    const grants = await db.query("SELECT id,owner_id,recipient_id,memory_id,version,shared_text,category,active,expires_at,published_at FROM app.grants WHERE active AND expires_at>now() ORDER BY published_at DESC");
    const activities = await db.query("SELECT id,owner_id,recipient_id,event_type,title,detail,created_at FROM app.audit_events ORDER BY created_at DESC,id DESC LIMIT 100");
    const invitations = await db.query("SELECT id,inviter_id,recipient_email,relationship,delivery_status,expires_at FROM app.invitations WHERE inviter_id=$1 AND status='pending' AND expires_at>now() ORDER BY created_at DESC", [user.id]);
    const revisions = await db.query("SELECT recipient_id,revision FROM app.sharing_controls");
    const own: Memory[] = memories.rows.map(m => ({ id: m.id, ownerId: m.owner_id, category: m.category, status: m.status, source: m.source_label, versions: m.versions, ...(m.suggestion_evidence ? { evidence: m.suggestion_evidence } : {}), ...(m.source_turn_id && m.source_conversation_id ? { sourceMessageId: m.source_turn_id, sourceConversationId: m.source_conversation_id } : {}) }));
    const received: Memory[] = grants.rows.filter(g => g.recipient_id === user.id).map(g => ({ id: g.memory_id, ownerId: g.owner_id, category: g.category, status: "confirmed", source: "Shared and confirmed by " + (people[g.owner_id]?.shortName ?? "your connection"), versions: [{ number: g.version, text: g.shared_text, createdAt: iso(g.published_at) }] }));
    const state: State = {
      schema: 1, memories: [...own, ...received],
      connections: connections.rows.map(c => ({ id: c.id, a: c.user_a, b: c.user_b, status: c.status, labelA: c.label_a_to_b, labelB: c.label_b_to_a })),
      grants: grants.rows.map(g => ({ id: g.id, ownerId: g.owner_id, recipientId: g.recipient_id, memoryId: g.memory_id, version: g.version, active: g.active, expiresAt: iso(g.expires_at), publishedAt: iso(g.published_at) })),
      activities: activities.rows.map(a => ({ id: a.id, ownerId: a.owner_id, recipientId: a.recipient_id ?? undefined, type: a.event_type, title: a.title, detail: a.detail, createdAt: iso(a.created_at) })),
      invitations: invitations.rows.map(i => ({ id: i.id, ownerId: i.inviter_id, email: i.recipient_email, relationship: i.relationship, delivery: i.delivery_status, expiresAt: iso(i.expires_at) })),
    };
    if (!people[user.id]) throw new HttpError(503, "Your workspace is being prepared. Please try again.");
    return { viewer: people[user.id], people, state, sharingRevisions: Object.fromEntries(revisions.rows.map(r => [r.recipient_id, Number(r.revision)])), localEmail: process.env.LOCAL_EMAIL === "true", ai: { ...aiSettings(), rerankAvailable: !!retrievalSettings().rerankModel }, ...await accountControls(db) };
  },true);
}
async function audit(db: PoolClient, user: SessionUser, type: string, title: string, detail: string, recipient: string | null = null, owner = user.id) {
  await db.query("INSERT INTO app.audit_events(owner_id,actor_id,recipient_id,event_type,title,detail) VALUES($1,$2,$3,$4,$5,$6)", [owner,user.id,recipient,type,title,detail]);
}
async function lockConnection(db: PoolClient, user: SessionUser, other: string) {
  const c = await db.query("SELECT id FROM app.connections WHERE status='accepted' AND ((user_a=$1 AND user_b=$2) OR (user_b=$1 AND user_a=$2)) FOR UPDATE", [user.id,other]);
  if (!c.rowCount) throw new HttpError(404, "This connection is unavailable.");
  return c.rows[0].id as string;
}
export async function action(user: SessionUser, value: WorkspaceAction) {
  let delivery: { id: string; email: string; token: string } | undefined;
  await userTransaction(user, async db => {
    await db.query("SELECT pg_advisory_xact_lock(726431002)");
    if (value.type === "memory.add") {
      const added = await db.query("INSERT INTO app.memories(owner_id,category) VALUES($1,$2) RETURNING id", [user.id,value.category]);
      await db.query("INSERT INTO app.memory_versions(memory_id,version,owner_id,body) VALUES($1,1,$2,$3)", [added.rows[0].id,user.id,value.text]);
      await audit(db,user,"memory","You added a private memory",value.category + " · only visible to you.");
    } else if (value.type === "memory.mergeSuggestion") {
      if (value.suggestionId === value.targetId) throw new HttpError(400, "Choose a different confirmed memory to update.");
      const rows = await db.query("SELECT id,current_version,status,source_turn_id,suggestion_evidence FROM app.memories WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE", [[value.suggestionId, value.targetId]]);
      const suggestion = rows.rows.find(row => row.id === value.suggestionId), target = rows.rows.find(row => row.id === value.targetId);
      if (!suggestion || !target || suggestion.status !== "suggested" || target.status !== "confirmed") throw new HttpError(409, "These review choices changed or are unavailable. Refresh and review again.");
      if (suggestion.current_version !== value.expectedSuggestionVersion || target.current_version !== value.expectedTargetVersion) throw new HttpError(409, "A memory changed in another window. Review the current versions before updating.");
      await db.query("INSERT INTO app.memory_versions(memory_id,version,owner_id,body,source_turn_id,source_evidence,reviewed_source) VALUES($1,$2,$3,$4,$5,$6,true)", [target.id, target.current_version + 1, user.id, value.text, suggestion.source_turn_id, suggestion.suggestion_evidence]);
      await db.query("UPDATE app.memories SET current_version=current_version+1,updated_at=now() WHERE id=$1", [target.id]);
      await db.query("UPDATE app.memories SET status='archived',updated_at=now() WHERE id=$1", [suggestion.id]);
      await recordReviewedMemory(db,user,target.id);
      await audit(db,user,"memory","You updated a memory from a reviewed suggestion","The update stays private. Existing shares keep their approved version.");
    } else if (value.type.startsWith("memory.")) {
      const v = value as Extract<WorkspaceAction, { id: string }>;
      const found = await db.query("SELECT id,current_version,status FROM app.memories WHERE id=$1 AND status<>'archived' FOR UPDATE", [v.id]);
      if (!found.rowCount) throw new HttpError(404,"This memory is unavailable.");
      const memory = found.rows[0];
      if ("expectedVersion" in v && memory.current_version !== v.expectedVersion) throw new HttpError(409,"This memory changed in another window. Refresh and review it again.");
      if (v.type === "memory.archive") {
        await db.query("UPDATE app.memories SET status='archived',updated_at=now() WHERE id=$1", [v.id]);
        await audit(db,user,"memory","You archived a memory","It is no longer available in fresh context requests. Its sharing grants were withdrawn.");
      } else if (v.type === "memory.confirm") {
        await db.query("UPDATE app.memories SET status='confirmed',updated_at=now() WHERE id=$1", [v.id]);
        await recordReviewedMemory(db,user,v.id);
        await audit(db,user,"memory","You confirmed a memory","It stays private until you choose to share.");
      } else if (v.type === "memory.update") {
        if (v.category && memory.status !== "suggested") throw new HttpError(409,"This suggestion has already been reviewed. Refresh before changing it.");
        await db.query(`INSERT INTO app.memory_versions(memory_id,version,owner_id,body,source_turn_id,source_evidence,reviewed_source)
          SELECT $1,$2,$3,$4,source_turn_id,source_evidence,reviewed_source FROM app.memory_versions WHERE memory_id=$1 AND version=$5`, [v.id,memory.current_version+1,user.id,v.text,memory.current_version]);
        await db.query("UPDATE app.memories SET current_version=current_version+1,status=$2,category=coalesce($3,category),updated_at=now() WHERE id=$1", [v.id,v.confirm ? "confirmed" : memory.status,v.category??null]);
        if(v.confirm)await recordReviewedMemory(db,user,v.id);
        await audit(db,user,"memory","You updated a memory","The new version stays private until you publish a sharing update.");
      }
    } else if (value.type === "sharing.publish" || value.type === "sharing.revoke") {
      const connectionId = await lockConnection(db,user,value.recipientId);
      const control = await db.query("SELECT revision FROM app.sharing_controls WHERE owner_id=$1 AND recipient_id=$2 FOR UPDATE", [user.id,value.recipientId]);
      if (!control.rowCount) throw new HttpError(409,"Refresh your connection before sharing.");
      if (value.type === "sharing.publish" && Number(control.rows[0].revision) !== value.expectedRevision) throw new HttpError(409,"Sharing changed in another window. Refresh and review the selection again.");
      if (value.type === "sharing.publish") {
        // Lock source rows after the connection, in stable order. Never silently publish a newer version.
        for (const s of [...value.selections].sort((a,b)=>a.memoryId.localeCompare(b.memoryId))) {
          const m = await db.query("SELECT current_version FROM app.memories WHERE id=$1 AND status='confirmed' FOR UPDATE", [s.memoryId]);
          if (!m.rowCount || m.rows[0].current_version !== s.version) throw new HttpError(409,"A selected memory changed. Refresh and review it before sharing.");
        }
      }
      await db.query("UPDATE app.grants SET active=false,revoked_at=now() WHERE owner_id=$1 AND recipient_id=$2 AND active", [user.id,value.recipientId]);
      if (value.type === "sharing.publish") for (const s of value.selections) {
        await db.query(`INSERT INTO app.grants(owner_id,recipient_id,connection_id,memory_id,version,shared_text,category,expires_at)
          SELECT m.owner_id,$2,$3,m.id,v.version,v.body,m.category,now()+($5::integer*interval '1 day')
          FROM app.memories m JOIN app.memory_versions v ON v.memory_id=m.id AND v.version=$4 WHERE m.id=$1`, [s.memoryId,value.recipientId,connectionId,s.version,value.days]);
      }
      await db.query("UPDATE app.sharing_controls SET revision=revision+1 WHERE owner_id=$1 AND recipient_id=$2", [user.id,value.recipientId]);
      await audit(db,user,"sharing",value.type==="sharing.publish"&&value.selections.length ? "You published reviewed context" : "You withdrew shared context",value.type==="sharing.publish"&&value.selections.length ? `${value.selections.length} approved memories · expires in ${value.days} days. Future edits stay private.` : "Fresh requests can no longer retrieve these memories. Earlier disclosures cannot be recalled.",value.recipientId);
    } else if (value.type === "connection.disconnect") {
      const result = await db.query("UPDATE app.connections SET status='disconnected',updated_at=now() WHERE id=$1 AND status='accepted' RETURNING id", [value.id]);
      if (!result.rowCount) throw new HttpError(404,"This connection is unavailable.");
    } else if (value.type === "invitation.create") {
      if (value.email === user.email.toLowerCase()) throw new HttpError(400,"Invite someone with a different email address.");
      const token = randomBytes(32).toString("hex");
      const result = await db.query(`INSERT INTO app.invitations(inviter_id,recipient_email,relationship,token_hash) VALUES($1,$2,$3,$4)
        ON CONFLICT(inviter_id,recipient_email) WHERE status='pending'
        DO UPDATE SET token_hash=excluded.token_hash,expires_at=now()+interval '7 days',delivery_status='pending' RETURNING id`, [user.id,value.email,value.relationship,hash(token)]);
      delivery = { id: result.rows[0].id,email:value.email,token };
      await audit(db,user,"sharing","You invited a connection","An invitation was prepared. Accepting it shares no memories automatically.");
    }
  });
  if (delivery) {
    let status="sent";
    try { await sendLocalMail(delivery.email,"An invitation to connect on ConnectedMind",`${user.name} invited you to connect on ConnectedMind.\n\nOpen this link with the invited, verified email address:\n${applicationOrigin()}/connections/accept?token=${delivery.token}\n\nThis invitation expires in 7 days. Accepting shares no memories automatically.`); }
    catch { status="failed"; }
    await userTransaction(user,db=>db.query("UPDATE app.invitations SET delivery_status=$2 WHERE id=$1",[delivery!.id,status]));
    if (status==="failed") return "Your invitation was saved, but email delivery failed. Check Mailpit and invite this address again to retry.";
  }
  return null;
}
export async function previewInvitation(user: SessionUser, token: string) {
  if (!invitationSchema.safeParse({token}).success) throw new HttpError(404,"This invitation is unavailable for this account.");
  return userTransaction(user, async db => {
    const result=await db.query("SELECT p.display_name,i.expires_at FROM app.invitations i JOIN app.profiles p ON p.id=i.inviter_id WHERE i.token_hash=$1 AND i.recipient_email=$2 AND i.status='pending' AND i.expires_at>now()",[hash(token),user.email.toLowerCase()]);
    if (!result.rowCount) throw new HttpError(404,"This invitation is unavailable for this account.");
    return { name:result.rows[0].display_name as string, expiresAt:iso(result.rows[0].expires_at) };
  });
}
export async function acceptInvitation(user: SessionUser, token: string) {
  try { await userTransaction(user,db=>db.query("SELECT app.accept_invitation($1)",[hash(token)])); }
  catch (e) { if ((e as {code?:string}).code==="P0002") throw new HttpError(404,"This invitation is unavailable for this account."); throw e; }
}
export async function queryContext(user: SessionUser, question: string, scope: string) {
  // Deliberately returns context, not an invented model response. The question is not stored.
  const w=await workspace(user);
  const facts=(w.preferences.useMemory?accessibleFacts(w.state,user.id,Date.now(),w.people):[]).filter(f=>scope==="all"||f.ownerId===scope||f.ownerId===user.id).slice(0,30);
  await userTransaction(user,async db=>{
    for(const owner of new Set(facts.filter(f=>f.shared).map(f=>f.ownerId))) await audit(db,user,"access",`${user.name} requested shared context`,`${facts.filter(f=>f.ownerId===owner).length} approved memories were retrieved. The question was not recorded.`,user.id,owner);
  });
  return { facts, text: !w.preferences.useMemory ? "Saved memory use is off. Your memories remain stored. Enable it in Settings & data to use them as context." : facts.length ? "These are the approved facts available in this scope. This request retrieved context without generating an AI answer." : "No approved context is available in this scope. Add a private memory or ask your connection to share relevant context.", mode:"context-only" };
}
