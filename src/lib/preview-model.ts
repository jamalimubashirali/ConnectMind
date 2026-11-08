export type UserId = string;
export type Category = "Education" | "Career" | "Goals" | "Projects" | "Skills" | "Personal";
export type Person = { id: UserId; name: string; shortName: string; initials: string; role: string; color: string };
export type Version = { number: number; text: string; createdAt: string };
export type Memory = { id: string; ownerId: UserId; category: Category; status: "confirmed" | "suggested" | "archived"; source: string; versions: Version[]; evidence?: string; sourceMessageId?: string; sourceConversationId?: string };
export type Connection = { id?: string; a: UserId; b: UserId; status: "accepted" | "disconnected"; labelA?: string; labelB?: string };
export type Grant = { id: string; ownerId: UserId; recipientId: UserId; memoryId: string; version: number; active: boolean; expiresAt: string | null; publishedAt: string };
export type Activity = { id: string; ownerId: UserId; recipientId?: UserId; type: "memory" | "sharing" | "access"; title: string; detail: string; createdAt: string };
export type Invitation = { id: string; ownerId: UserId; email: string; relationship: string; delivery?: string; expiresAt?: string };
export type State = { schema: 1; memories: Memory[]; connections: Connection[]; grants: Grant[]; activities: Activity[]; invitations: Invitation[] };
export type ContextFact = { id: string; ownerId: UserId; text: string; version: number; category: Category; source: string; shared: boolean };
export const PEOPLE: Record<UserId, Person> = {
  mubashir: { id: "mubashir", name: "Mubashir Jamali", shortName: "Mubashir", initials: "MJ", role: "Your personal space", color: "sage" },
  ahmed: { id: "ahmed", name: "Ahmed Jamali", shortName: "Ahmed", initials: "AJ", role: "Father · sample account", color: "sand" },
  sara: { id: "sara", name: "Sara Khan", shortName: "Sara", initials: "SK", role: "Mentor · sample account", color: "lilac" }
};
export const CATEGORIES: Category[] = ["Education", "Career", "Goals", "Projects", "Skills", "Personal"];
const uid = (prefix: string) => prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
export const current = (memory: Memory): Version => memory.versions[memory.versions.length - 1];
export const connected = (state: State, a: UserId, b: UserId) => state.connections.some(c => c.status === "accepted" && ((c.a === a && c.b === b) || (c.a === b && c.b === a)));
export const connectionsFor = (state: State, user: UserId): Person[] => state.connections.filter(c => c.status === "accepted" && (c.a === user || c.b === user)).map(c => PEOPLE[c.a === user ? c.b : c.a]);
export const relation = (viewer: UserId, other: UserId) => viewer === "mubashir" ? (other === "ahmed" ? "Father" : "Mentor") : other === "mubashir" ? (viewer === "ahmed" ? "Son" : "Mentee") : "Connection";
export function createSeed(now = Date.now()): State {
  const date = (minutes = 0) => new Date(now - minutes * 60000).toISOString();
  const memory = (id: string, ownerId: UserId, category: Category, text: string, status: Memory["status"] = "confirmed", source = "A conversation with your assistant"): Memory => ({ id, ownerId, category, status, source, versions: [{ number: 1, text, createdAt: date(60) }] });
  const memories = [
    memory("education", "mubashir", "Education", "I have a bachelor's degree in Computer Science."),
    memory("career", "mubashir", "Career", "I want to build AI systems that help people make better decisions."),
    memory("goals", "mubashir", "Goals", "I’m exploring graduate research opportunities for fall 2027."),
    memory("project", "mubashir", "Projects", "I’m building ConnectedMind, a network for sharing personal AI context with permission."),
    memory("skills", "mubashir", "Skills", "I work across Python, TypeScript, and full-stack development."),
    memory("private", "mubashir", "Personal", "I’m quietly exploring an opportunity at Northstar Labs.", "confirmed", "A private note · sample data"),
    memory("suggestion-research", "mubashir", "Goals", "I’d like to focus my research on natural language processing.", "suggested"),
    memory("suggestion-planning", "mubashir", "Personal", "Weekly planning works better for me than rigid daily schedules.", "suggested"),
    memory("father-preference", "ahmed", "Personal", "I appreciate clear tradeoffs when we make important decisions as a family."),
    memory("father-goal", "ahmed", "Goals", "I want to support my son's next step in education and his career."),
    memory("mentor-focus", "sara", "Career", "I help early-career AI engineers explore research directions.")
  ];
  const grant = (id: string, ownerId: UserId, recipientId: UserId, memoryId: string): Grant => ({ id, ownerId, recipientId, memoryId, version: 1, active: true, expiresAt: new Date(now + 30 * 86400000).toISOString(), publishedAt: date(35) });
  return {
    schema: 1, memories,
    connections: [{ a: "mubashir", b: "ahmed", status: "accepted" }, { a: "mubashir", b: "sara", status: "accepted" }],
    grants: [grant("g1", "mubashir", "ahmed", "education"), grant("g2", "mubashir", "ahmed", "career"), grant("g3", "mubashir", "ahmed", "goals"), grant("g4", "mubashir", "sara", "project"), grant("g5", "ahmed", "mubashir", "father-preference"), grant("g6", "sara", "mubashir", "mentor-focus")],
    activities: [
      { id: "a1", ownerId: "mubashir", type: "memory", title: "A new memory is ready for review", detail: "You mentioned an interest in natural language processing.", createdAt: date(8) },
      { id: "a2", ownerId: "mubashir", recipientId: "ahmed", type: "access", title: "Ahmed used your shared context", detail: "Three approved memories were available to his assistant.", createdAt: date(22) },
      { id: "a3", ownerId: "mubashir", recipientId: "ahmed", type: "sharing", title: "You shared context with Ahmed", detail: "Education, career, and future plans · expires in 30 days.", createdAt: date(35) },
      { id: "a4", ownerId: "mubashir", type: "memory", title: "Your project context was updated", detail: "Your ConnectedMind project is part of your personal memory.", createdAt: date(60) }
    ], invitations: []
  };
}
export function accessibleFacts(state: State, viewer: UserId, now = Date.now(), people: Record<string, Person> = PEOPLE): ContextFact[] {
  const own = state.memories.filter(m => m.ownerId === viewer && m.status === "confirmed").map(m => ({ id: m.id, ownerId: m.ownerId, text: current(m).text, version: current(m).number, category: m.category, source: m.source, shared: false }));
  const shared = state.grants.filter(g => g.active && g.recipientId === viewer && (!g.expiresAt || Date.parse(g.expiresAt) > now) && connected(state, g.ownerId, viewer)).flatMap(g => {
    const m = state.memories.find(m => m.id === g.memoryId && m.ownerId === g.ownerId && m.status === "confirmed");
    const v = m?.versions.find(v => v.number === g.version);
    return m && v ? [{ id: m.id, ownerId: m.ownerId, text: v.text, version: v.number, category: m.category, source: "Shared and confirmed by " + (people[m.ownerId]?.shortName ?? "your connection"), shared: true }] : [];
  });
  return [...own, ...shared];
}
export const visibleGrants = (state: State, owner: UserId, recipient: UserId, now = Date.now()) => state.grants.filter(g => g.ownerId === owner && g.recipientId === recipient && g.active && (!g.expiresAt || Date.parse(g.expiresAt) > now) && connected(state, owner, recipient));
function event(state: State, entry: Omit<Activity, "id" | "createdAt">): State {
  return { ...state, activities: [{ ...entry, id: uid("event"), createdAt: new Date().toISOString() }, ...state.activities] };
}
export function addMemory(state: State, owner: UserId, text: string, category: Category, suggested = false): State {
  const body = text.trim();
  if (!body || body.length > 2000 || !CATEGORIES.includes(category)) return state;
  const m: Memory = { id: uid("memory"), ownerId: owner, category, status: suggested ? "suggested" : "confirmed", source: suggested ? "Your latest conversation · preview suggestion" : "A note you added", versions: [{ number: 1, text: body, createdAt: new Date().toISOString() }] };
  return event({ ...state, memories: [...state.memories, m] }, { ownerId: owner, type: "memory", title: suggested ? "A memory is ready for your review" : "You added a private memory", detail: category + " · only visible to you." });
}
export function confirmMemory(state: State, owner: UserId, id: string): State {
  const m = state.memories.find(m => m.id === id && m.ownerId === owner && m.status === "suggested");
  if (!m) return state;
  return event({ ...state, memories: state.memories.map(item => item.id === id ? { ...item, status: "confirmed" } : item) }, { ownerId: owner, type: "memory", title: "You confirmed a memory", detail: "It is private until you choose to share it." });
}
export function updateMemory(state: State, owner: UserId, id: string, text: string): State {
  const m = state.memories.find(m => m.id === id && m.ownerId === owner && m.status !== "archived");
  const body = text.trim();
  if (!m || !body || body.length > 2000 || current(m).text === body) return state;
  return event({ ...state, memories: state.memories.map(item => item.id === id ? { ...item, versions: [...item.versions, { number: current(item).number + 1, text: body, createdAt: new Date().toISOString() }] } : item) }, { ownerId: owner, type: "memory", title: "You updated a memory", detail: "The new version stays private until you publish a sharing update." });
}
export function archiveMemory(state: State, owner: UserId, id: string): State {
  if (!state.memories.some(m => m.id === id && m.ownerId === owner)) return state;
  return event({ ...state, memories: state.memories.map(m => m.id === id ? { ...m, status: "archived" } : m), grants: state.grants.map(g => g.ownerId === owner && g.memoryId === id ? { ...g, active: false } : g) }, { ownerId: owner, type: "memory", title: "You removed a memory from active context", detail: "It will no longer be included in fresh questions." });
}
export function publishSharing(state: State, owner: UserId, recipient: UserId, ids: string[], days: number | null, now = Date.now()): State {
  if (owner === recipient || !connected(state, owner, recipient)) return state;
  const selected = state.memories.filter(m => ids.includes(m.id) && m.ownerId === owner && m.status === "confirmed");
  const grants = state.grants.map(g => g.ownerId === owner && g.recipientId === recipient ? { ...g, active: false } : g);
  for (const m of selected) grants.push({ id: uid("grant"), ownerId: owner, recipientId: recipient, memoryId: m.id, version: current(m).number, active: true, expiresAt: days ? new Date(now + days * 86400000).toISOString() : null, publishedAt: new Date(now).toISOString() });
  return event({ ...state, grants }, { ownerId: owner, recipientId: recipient, type: "sharing", title: selected.length ? "You updated what " + PEOPLE[recipient].shortName + " can use" : "You stopped sharing with " + PEOPLE[recipient].shortName, detail: selected.length ? selected.length + " reviewed memories · future edits stay private." : "Fresh questions can no longer retrieve your context. Earlier disclosures cannot be recalled." });
}
export const revokeAccess = (state: State, owner: UserId, recipient: UserId) => publishSharing(state, owner, recipient, [], null);
export function recordAccess(state: State, viewer: UserId, facts: ContextFact[]): State {
  const owners = [...new Set(facts.filter(f => f.shared).map(f => f.ownerId))];
  let result = state;
  for (const owner of owners) result = event(result, { ownerId: owner, recipientId: viewer, type: "access", title: PEOPLE[viewer].shortName + " used your shared context", detail: facts.filter(f => f.ownerId === owner && f.shared).length + " approved memories were included in a sample response." });
  return result;
}
export function addInvitation(state: State, owner: UserId, email: string, relationship: string): State {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return state;
  return { ...state, invitations: [...state.invitations, { id: uid("invite"), ownerId: owner, email: email.trim(), relationship }] };
}
