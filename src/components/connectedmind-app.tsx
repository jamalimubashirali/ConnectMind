"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  Activity as ActivityIcon,
  ArrowDownLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Code2,
  Eye,
  Heart,
  History,
  Layers3,
  Lightbulb,
  Link2,
  LockKeyhole,
  Mail,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  CATEGORIES,
  PEOPLE as SAMPLE_PEOPLE,
  accessibleFacts,
  addInvitation,
  addMemory,
  archiveMemory,
  confirmMemory,
  connected,
  connectionsFor,
  createSeed,
  current,
  publishSharing,
  recordAccess,
  relation,
  revokeAccess,
  updateMemory,
  visibleGrants,
} from "@/lib/preview-model";
import type {
  Category,
  ContextFact,
  Memory,
  Person,
  State,
  UserId,
} from "@/lib/preview-model";
import type { Workspace, WorkspaceAction } from "@/lib/workspace-types";
import type { RetrievalInfo } from "@/lib/ai/retrieval";
import type { SavedReply } from "@/lib/conversation-types";
import { useConversations } from "./use-conversations";
import { useMemoryPreparation } from "./use-memory-preparation";
import { AssistantMarkdown } from "./assistant-markdown";
import { ResponseDetails } from "./response-details";
import { relatedMemories } from "@/lib/memory-review";
import { authClient } from "@/lib/auth-client";
import {AccountSettings} from "./account-settings";
import {GettingStarted} from "./getting-started";
const PEOPLE = SAMPLE_PEOPLE;
const RequestContext = createContext({ busy: false, error: "", live: false });

type View = "assistant" | "memory" | "people" | "activity" | "settings";
type Modal =
  | { type: "add" }
  | { type: "edit"; memory: Memory }
  | { type: "share"; person: Person; revision?: number }
  | { type: "disconnect"; person: Person; id: string }
  | { type: "invite" }
  | { type: "help" }
  | { type: "reset" }
  | { type: "rename-chat"; id: string; title: string }
  | { type: "delete-chat"; id: string; title: string }
  | { type: "source-message"; conversationId: string; messageId: string }
  | null;
type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  facts?: ContextFact[];
  sourceIds?: string[];
  mode?: string;
  model?: string;
  retrieval?: RetrievalInfo;
  turnId?: string;
  failed?: boolean;
  saved?: boolean;
  extractionComplete?: boolean;
  historyAllowed?: boolean;
  history?: SavedReply["history"];
  timings?: SavedReply["timings"];
};
const STORAGE_KEY = "connectedmind-design-v1";
const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  Education: BookOpen,
  Career: Briefcase,
  Goals: Target,
  Projects: Layers3,
  Skills: Code2,
  Personal: Heart,
};
const NAV: { id: View; title: string; icon: LucideIcon }[] = [
  { id: "assistant", title: "Your assistant", icon: MessageSquare },
  { id: "memory", title: "Memory", icon: Layers3 },
  { id: "people", title: "People", icon: Users },
  { id: "activity", title: "Activity", icon: ActivityIcon },
  { id: "settings", title: "Settings & data", icon: Settings2 },
];

function Mark({ small = false }: { small?: boolean }) {
  return (
    <svg
      className={small ? "brand-mark small" : "brand-mark"}
      width="36"
      height="36"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M10 10 26 10 26 26 10 26Z M10 10 26 26 M26 10 10 26"
        stroke="currentColor"
        strokeWidth="1.3"
        opacity=".5"
      />
      <circle cx="10" cy="10" r="4.4" fill="currentColor" />
      <circle cx="26" cy="10" r="4.4" fill="currentColor" />
      <circle cx="10" cy="26" r="4.4" fill="currentColor" />
      <circle cx="26" cy="26" r="4.4" fill="currentColor" />
      <circle cx="18" cy="18" r="3.2" fill="currentColor" />
    </svg>
  );
}
function Avatar({ person, size = "" }: { person: Person; size?: string }) {
  return (
    <span className={`avatar ${person.color} ${size}`} aria-hidden="true">
      {person.initials}
    </span>
  );
}
function Pill({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`pill ${tone}`}>{children}</span>;
}
function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    day: "numeric",
  }).format(new Date(date));
}
function NetworkArt({ user, people }: { user: Person; people: Person[] }) {
  const first = people[0],
    second = people[1];
  return (
    <div
      className="network-art"
      aria-label="Your context connects to people only with permission"
    >
      <div className="network-orbit orbit-one" />
      <div className="network-orbit orbit-two" />
      <svg viewBox="0 0 280 180" className="network-lines" aria-hidden="true">
        <path
          d="M78 92 C126 92 125 39 205 39 M78 92 C132 92 132 143 205 143"
          fill="none"
          stroke="#9eb8a8"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <circle cx="135" cy="68" r="4" fill="#f7faf1" stroke="#6a9280" />
        <circle cx="138" cy="116" r="4" fill="#f7faf1" stroke="#6a9280" />
      </svg>
      <div className="art-self">
        <Avatar person={user} />
        <span>Your mind</span>
      </div>
      {first && (
        <div className="art-person first">
          <Avatar person={first} />
          <span>
            {first.shortName}
            <small>{first.role}</small>
          </span>
          <span className="art-lock">
            <LockKeyhole size={10} />
          </span>
        </div>
      )}
      {second && (
        <div className="art-person second">
          <Avatar person={second} />
          <span>
            {second.shortName}
            <small>{second.role}</small>
          </span>
          <span className="art-lock">
            <LockKeyhole size={10} />
          </span>
        </div>
      )}
      <span className="art-label">
        <ShieldCheck size={12} />
        Connected by permission
      </span>
    </div>
  );
}
function Dialog({
  title,
  eyebrow,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const request = useContext(RequestContext);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "wide" : ""}`}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!request.busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !request.busy) onClose();
      }}
    >
      <div className="dialog-inner">
        <header className="dialog-header">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2 id="dialog-title">{title}</h2>
          </div>
          <button
            disabled={request.busy}
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <fieldset disabled={request.busy} className="dialog-fields">
          {children}
        </fieldset>
        {request.error && (
          <p className="form-error" role="alert">
            {request.error}
          </p>
        )}
      </div>
    </dialog>
  );
}

export default function ConnectedMindApp({
  initialWorkspace,
}: {
  initialWorkspace?: Workspace;
}) {
  const live = !!initialWorkspace;
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const PEOPLE = workspace?.people ?? SAMPLE_PEOPLE;
  const [state, setState] = useState<State>(
    () => initialWorkspace?.state ?? createSeed()
  );
  const [mutating, setMutating] = useState(false),
    [requestError, setRequestError] = useState("");
  const mutationLock = useRef(false);
  const workspaceGeneration = useRef(0);
  const aiLock = useRef(false);
  const [extracting, setExtracting] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<Record<string, boolean>>({});
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<View>("assistant");
  const [userId, setUserId] = useState<UserId>(
    initialWorkspace?.viewer.id ?? "mubashir"
  );
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [filter, setFilter] = useState("All memories");
  const [search, setSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState("All activity");
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState("");
  const [question, setQuestion] = useState("");
  const [sampleBusy, setBusy] = useState<UserId | null>(null);
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [contextScope, setContextScope] = useState<UserId | "all">("all");
  const [scopeOpen, setScopeOpen] = useState(false);
  const [rerankEnabled, setRerankEnabled] = useState(true), [waitingForPreparation, setWaitingForPreparation] = useState(false);
  const latestState = useRef(state);
  const messageEnd = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const conversations = useConversations(live, userId, request, setRequestError, page => {
    const scope = page.turns.at(-1)?.scope;
    setContextScope(scope === "all" || scope && PEOPLE[scope] ? scope : "all");
  });
  const busy = live ? (conversations.busy || conversations.loading || conversations.changing || waitingForPreparation ? userId : null) : sampleBusy;
  const indexRevision = state.memories.filter(memory => memory.status === "confirmed").map(memory => memory.id + ":" + current(memory).number).join("|") + state.grants.map(grant => grant.id + ":" + grant.active).join("|");
  const preparation = useMemoryPreparation(live && !!workspace?.ai.enabled && !!workspace.preferences.useMemory, userId, indexRevision, busy !== null || mutating || !!question.trim() || !!extracting, request);
  latestState.current = state;
  useEffect(() => {
    if (live) {
      setHydrated(true);
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (
        saved?.schema === 1 &&
        Array.isArray(saved.memories) &&
        Array.isArray(saved.grants) &&
        Array.isArray(saved.connections) &&
        Array.isArray(saved.activities) &&
        Array.isArray(saved.invitations)
      )
        setState(saved);
    } catch {
      /* An unavailable browser store starts a fresh preview. */
    }
    setHydrated(true);
  }, [live]);
  useEffect(() => {
    if (hydrated && !live) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        /* The design remains usable without persistence. */
      }
    }
  }, [state, hydrated, live]);
  useEffect(() => {
    setRequestError("");
  }, [modal]);
  useEffect(() => {
    if (!live) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && !mutationLock.current)
        void refreshWorkspace();
    };
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [live]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if ((messages[userId]?.length ?? 0) > 0)
      messageEnd.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
  }, [messages, userId]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountOpen(false);
        setScopeOpen(false);
        setMobileNav(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view, userId]);
  const user = PEOPLE[userId];
  const people = live
    ? state.connections
        .filter(
          (c) => c.status === "accepted" && (c.a === userId || c.b === userId)
        )
        .map((c) => PEOPLE[c.a === userId ? c.b : c.a])
        .filter(Boolean)
    : connectionsFor(state, userId);
  const getRelation = (id: string) => {
    if (!live) return relation(userId, id);
    const c = state.connections.find(
      (c) => (c.a === userId && c.b === id) || (c.b === userId && c.a === id)
    );
    return (c?.a === userId ? c?.labelA : c?.labelB) ?? "Connection";
  };
  const own = state.memories.filter(
    (m) => m.ownerId === userId && m.status !== "archived"
  );
  const confirmed = own.filter((m) => m.status === "confirmed");
  const pending = own.filter((m) => m.status === "suggested");
  const allContext = accessibleFacts(state, userId, Date.now(), PEOPLE);
  const received = allContext.filter((f) => f.shared);
  const chat: Message[] = live ? (conversations.page?.turns ?? []).flatMap(turn => [
    { id: turn.id, turnId: turn.id, role: "user" as const, text: turn.question, saved: !turn.localOnly, extractionComplete: turn.extractionComplete },
    ...(turn.reply ? [{ id: turn.assistantId, turnId: turn.id, role: "assistant" as const, ...turn.reply, historyAllowed: turn.historyAllowed }] :
      turn.state === "failed" ? [{ id: turn.assistantId, turnId: turn.id, role: "assistant" as const, text: turn.error ?? "The reply could not be completed.", failed: true }] : []),
  ]) : messages[userId] ?? [];
  const lastSavedTurn = conversations.page?.turns.at(-1);
  useEffect(() => {
    if (live && lastSavedTurn) messageEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    if(live && conversations.selectedId && !lastSavedTurn && !conversations.loading)window.scrollTo(0,0);
    if(live && lastSavedTurn?.state==="completed")void refreshWorkspace();
  }, [live, conversations.selectedId, conversations.loading, lastSavedTurn?.id, lastSavedTurn?.state]);
  const navigate = (target: View) => {
    setView(target);
    setMobileNav(false);
    setAccountOpen(false);
  };
  const notify = (text: string) => setToast(text);
  async function startConversation() {
    if (live && !await conversations.startNew()) return;
    if (!live) setMessages(p => ({ ...p, [userId]: [] }));
    setQuestion(""); navigate("assistant");
    notify("A fresh conversation. Your approved memory is still available.");
  }
  async function request(path: string, payload?: unknown, method?: string) {
    const response = await fetch(path, {
      cache: "no-store",
      ...(method ? { method } : {}),
      ...(payload === undefined
        ? {}
        : {
            method: method ?? "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }),
    });
    const data = await response.json();
    if (response.status === 401) {
      setState({
        schema: 1,
        memories: [],
        grants: [],
        connections: [],
        activities: [],
        invitations: [],
      });
      setMessages({});
      conversations.clear();
      window.location.replace("/sign-in");
      throw new Error("Please sign in again.");
    }
    if (!response.ok) throw new Error(data.error ?? "Please try again.");
    return data;
  }
  async function refreshWorkspace() {
    const generation = workspaceGeneration.current;
    try {
      const w: Workspace = await request("/api/workspace");
      if (!mutationLock.current && generation === workspaceGeneration.current) {
        setWorkspace(w);
        setState(w.state);
      }
    } catch (e) {
      if (generation === workspaceGeneration.current)
        setRequestError(
          e instanceof Error ? e.message : "Could not refresh your workspace."
        );
    }
  }
  async function savePreferences(changes:{useMemory?:boolean;useSummaries?:boolean;onboardingDismissed?:boolean}) {
    if(!workspace||mutationLock.current)throw new Error("Please wait for the current change to finish.");
    mutationLock.current=true;workspaceGeneration.current++;setMutating(true);
    try {
      const result=await request("/api/account/preferences",{expectedRevision:workspace.preferences.revision,...changes},"PATCH");
      setWorkspace(result.workspace);setState(result.workspace.state);
    }finally{workspaceGeneration.current++;mutationLock.current=false;setMutating(false);}
  }
  async function guideStep(step:number) {
    if(step===0){navigate("assistant");setQuestion("I am learning TypeScript and building a fictional garden planner.");document.getElementById("question")?.focus();}
    else if(step===1){if(!pending.length){const message=chat.findLast(m=>m.role==="user"&&m.saved&&!m.extractionComplete);if(message)await findMemories(message);else notify("Open a chat and choose Find memories under one of your own messages.");}setFilter("Needs review");navigate("memory");}
    else if(await conversations.startNew()){
      const target=state.memories.find(m=>m.id===workspace?.onboarding.memoryId);
      const prompts:Record<Category,string>={Education:"What am I studying or learning?",Career:"What have I told you about my work plans?",Goals:"What goals have I shared before?",Projects:"Which project am I building?",Skills:"What am I learning or working on?",Personal:"What personal preferences have I shared?"};
      navigate("assistant");setQuestion(target?prompts[target.category]:"What do you remember about me from our other conversations?");
    }
  }
  async function mutate(
    action: WorkspaceAction,
    message: string,
    close = true
  ) {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    workspaceGeneration.current++;
    setMutating(true);
    setRequestError("");
    try {
      const data = await request("/api/workspace/actions", action);
      setWorkspace(data.workspace);
      setState(data.workspace.state);
      if (close) setModal(null);
      notify(data.warning ?? message);
      return true;
    } catch (e) {
      setRequestError(
        e instanceof Error ? e.message : "Could not save this change."
      );
      return false;
    } finally {
      workspaceGeneration.current++;
      mutationLock.current = false;
      setMutating(false);
    }
  }
  async function signOut() {
    if (mutationLock.current) return;
    mutationLock.current = true;
    setMutating(true);
    try {
      const result = await authClient.signOut();
      if (result.error)
        throw new Error("Could not sign out. Please try again.");
      setMessages({});
      window.location.assign("/sign-in");
    } catch (e) {
      setRequestError(e instanceof Error ? e.message : "Could not sign out.");
      mutationLock.current = false;
      setMutating(false);
    }
  }
  const switchUser = (id: UserId) => {
    setUserId(id);
    setAccountOpen(false);
    setView("assistant");
    setContextScope("all");
    setQuestion("");
    setSearch("");
    setFilter("All memories");
    setModal(null);
    notify(
      "Now previewing " +
        PEOPLE[id].shortName +
        "’s view. All accounts contain sample data."
    );
  };
  async function sendQuestion(text: string) {
    const value = text.trim();
    if (!value || value.length > 2000 || busy || aiLock.current || mutationLock.current) return;
    aiLock.current = true;
    setRequestError(""); setQuestion(""); setView("assistant");
    const requester = userId, scope = contextScope, id = crypto.randomUUID();
    if (live) {
      try { setWaitingForPreparation(true); await preparation.wait(); setWaitingForPreparation(false); await conversations.send(value, scope, rerankEnabled); }
      finally { setWaitingForPreparation(false); aiLock.current = false; }
      return;
    }
    setBusy(requester);
    setMessages(previous => ({ ...previous, [requester]: [...(previous[requester] ?? []), { id, role: "user", text: value }] }));
    await new Promise((resolve) => setTimeout(resolve, 650));
    let facts = accessibleFacts(latestState.current, requester);
    if (scope !== "all")
      facts = facts.filter(
        (f) => f.ownerId === scope || f.ownerId === requester
      );
    if (requester === "ahmed" && /son|mubashir/i.test(value))
      facts = facts.filter((f) => f.ownerId === "mubashir");
    else if (/career|education|research|next step|plans|future/i.test(value))
      facts = facts.filter((f) => f.category !== "Personal");
    const chosen = facts.slice(0, 6);
    const body = chosen.length
      ? "Here’s the context available for this question. These are the facts I can draw on:"
      : "I don’t have approved context for that question. You can add a personal memory or ask your connection to share relevant information.";
    setMessages((previous) => ({
      ...previous,
      [requester]: [
        ...(previous[requester] ?? []),
        { id: id + "-reply", role: "assistant", text: body, facts: chosen },
      ],
    }));
    setState((previous) => recordAccess(previous, requester, chosen));
    setBusy(null);
    aiLock.current = false;
  }
  async function findMemories(message: Message) {
    if (aiLock.current || mutationLock.current || extracted[message.id] || message.extractionComplete || !message.saved) return;
    aiLock.current = true;
    mutationLock.current = true;
    workspaceGeneration.current++;
    setExtracting(message.id);
    setMutating(true);
    setRequestError("");
    try {
      await preparation.wait();
      const data = await request("/api/assistant/suggestions", {
        messageId: message.id,
        requestId: crypto.randomUUID(),
      });
      setWorkspace(data.workspace);
      setState(data.workspace.state);
      setExtracted((p) => ({ ...p, [message.id]: true }));
      await conversations.refresh();
      notify(
        data.count
          ? `${data.count} private ${
              data.count === 1 ? "suggestion is" : "suggestions are"
            } ready in Memory. Review before confirming.`
          : "No new durable memories found in this message."
      );
    } catch (e) {
      setRequestError(
        e instanceof Error ? e.message : "Could not find memories."
      );
    } finally {
      workspaceGeneration.current++;
      mutationLock.current = false;
      aiLock.current = false;
      setExtracting(null);
      setMutating(false);
    }
  }
  function showMemoryReview() {
    setFilter("Needs review");
    navigate("memory");
  }
  const currentTitle = NAV.find((item) => item.id === view)!.title;

  return (
    <RequestContext.Provider
      value={{ busy: mutating, error: requestError, live }}
    >
      <div className="app-shell" aria-busy={mutating}>
        {mobileNav && (
          <button
            className="nav-overlay"
            aria-label="Close navigation"
            onClick={() => setMobileNav(false)}
          />
        )}
        <aside className={`sidebar ${mobileNav ? "mobile-open" : ""}`}>
          <button
            className="brand"
            onClick={() => navigate("assistant")}
            aria-label="ConnectedMind home"
          >
            <Mark />
            <span>
              connected<span className="brand-thin">mind</span>
              <small>YOUR WORLD, IN CONTEXT</small>
            </span>
          </button>
          <button
            className="new-conversation"
            disabled={busy !== null || !!extracting}
            onClick={() => void startConversation()}
          >
            <Plus size={17} />
            New conversation<span>↗</span>
          </button>
          <div className="nav-caption">YOUR SPACE</div>
          <nav aria-label="Main navigation">
            {NAV.filter(item=>live||item.id!=="settings").map((item) => (
              <button
                key={item.id}
                className={`nav-item ${view === item.id ? "active" : ""}`}
                onClick={() => navigate(item.id)}
                aria-current={view === item.id ? "page" : undefined}
              >
                <item.icon size={18} />
                <span>{item.title}</span>
                {item.id === "memory" && pending.length > 0 && (
                  <b className="nav-count">{pending.length}</b>
                )}
                {view === item.id && <span className="active-dot" />}
              </button>
            ))}
          </nav>
          {live && <section className="conversation-list" aria-label="Saved conversations">
            <div className="nav-caption">YOUR CHATS</div>
            <label className="chat-search"><Search size={13}/><input aria-label="Search your chats" placeholder="Search chats" maxLength={120} value={conversations.search} onChange={event => conversations.setSearch(event.target.value)}/>{conversations.search && <button type="button" aria-label="Clear chat search" onClick={() => conversations.setSearch("")}><X size={12}/></button>}</label>
            {conversations.searching && <p className="chat-list-empty" role="status">Searching…</p>}
            {conversations.loading && <p className="chat-list-empty" role="status">Loading conversations…</p>}
            {!conversations.loading && !conversations.searching && conversations.list.length === 0 && <p className="chat-list-empty">{conversations.search ? "No conversations match this search." : "Your conversations will appear here."}</p>}
            <div className="conversation-list-scroll">{conversations.list.map(item => <div key={item.id} className={`conversation-list-row ${item.id === conversations.selectedId ? "selected" : ""}`}>
              <button className="conversation-open" aria-current={item.id === conversations.selectedId ? "page" : undefined} onClick={() => { void conversations.open(item.id); setQuestion(""); navigate("assistant"); }} title={item.title}><MessageSquare size={13}/><span>{item.title}{item.matchPreview && <small>{item.matchPreview}</small>}</span>{item.processing && <span className="chat-processing-dot" aria-label="Reply in progress"/>}</button>
              <button className="subtle-icon" aria-label={"Rename " + item.title} disabled={conversations.changing} onClick={() => setModal({ type: "rename-chat", id: item.id, title: item.title })}><Pencil size={12}/></button>
              <button className="subtle-icon" aria-label={"Delete " + item.title} disabled={conversations.changing} onClick={() => setModal({ type: "delete-chat", id: item.id, title: item.title })}><Trash2 size={12}/></button>
            </div>)}</div>
            {conversations.nextCursor && <button className="text-button chat-list-more" disabled={conversations.changing} onClick={() => void conversations.more()}>More conversations</button>}
          </section>}
          <div className="sidebar-connections">
            <div className="nav-caption">
              CONNECTED WITH
              <button
                className="subtle-icon"
                aria-label="Invite a person"
                onClick={() => setModal({ type: "invite" })}
              >
                <Plus size={14} />
              </button>
            </div>
            {people.map((person) => (
              <button
                key={person.id}
                className="sidebar-person"
                onClick={() => {
                  navigate("people");
                }}
              >
                <Avatar person={person} size="tiny" />
                <span>
                  {person.shortName}
                  <small>{getRelation(person.id)}</small>
                </span>
                <span className="connection-dot" />
              </button>
            ))}
          </div>
          <div className="sidebar-bottom">
            <div className="privacy-note">
              <ShieldCheck size={20} />
              <strong>
                Yours to keep.
                <br />
                Yours to share.
              </strong>
              <p>Your private memories stay yours. You choose what connects.</p>
              <button onClick={() => setModal({ type: "help" })}>
                How it works
                <ArrowUpRight size={13} />
              </button>
            </div>
            <button
              className="sidebar-help"
              onClick={() => setModal({ type: "help" })}
            >
              <CircleHelp size={17} />A little guidance
              <ArrowUpRight size={14} />
            </button>
            <button
              className="sidebar-profile"
              onClick={() => setAccountOpen(!accountOpen)}
            >
              <Avatar person={user} size="small" />
              <span>
                {user.shortName}
                <small>Personal workspace</small>
              </span>
              <Settings2 size={16} />
            </button>
          </div>
        </aside>
        <div className="app-main">
          <header className="topbar">
            <div className="breadcrumbs">
              <button
                className="icon-button mobile-menu"
                aria-label="Open navigation"
                onClick={() => setMobileNav(true)}
              >
                <Menu size={20} />
              </button>
              <span>Personal workspace</span>
              <ChevronRight size={13} />
              <strong>{currentTitle}</strong>
            </div>
            <div className="header-actions">
              <span className="preview-label">
                <span />
                {live ? "Local workspace" : "Design preview"}
              </span>
              <button
                className="icon-button search-shortcut"
                aria-label="Search memories"
                onClick={() => {
                  navigate("memory");
                  setFilter("All memories");
                  setTimeout(() => searchRef.current?.focus(), 50);
                }}
              >
                <Search size={18} />
              </button>
              <div className="account-container">
                <button
                  className="account-button"
                  aria-label={user.shortName + "\u2019s view"}
                  aria-expanded={accountOpen}
                  onClick={() => setAccountOpen(!accountOpen)}
                >
                  <Avatar person={user} size="small" />
                  <span>{user.shortName}’s view</span>
                  <ChevronDown size={13} />
                </button>
                {accountOpen && (
                  <div className="account-menu">
                    <span className="eyebrow">
                      {live ? "YOUR ACCOUNT" : "SWITCH SAMPLE ACCOUNT"}
                    </span>
                    {live ? (
                      <>
                        <p className="account-name">{user.name}</p>
                        <button onClick={()=>navigate("settings")}>Settings & data</button>
                        <button disabled={mutating} onClick={signOut}>
                          Sign out
                        </button>
                      </>
                    ) : (
                      (["mubashir", "ahmed"] as UserId[]).map((id) => (
                        <button key={id} onClick={() => switchUser(id)}>
                          <Avatar person={PEOPLE[id]} size="small" />
                          <span>
                            {PEOPLE[id].name}
                            <small>
                              {id === "mubashir"
                                ? "Your sample account"
                                : "Father’s sample account"}
                            </small>
                          </span>
                          {id === userId && <Check size={16} />}
                        </button>
                      ))
                    )}
                    <div className="menu-separator" />
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        setModal({ type: "help" });
                      }}
                    >
                      <CircleHelp size={17} />
                      <span>
                        {live ? "About your workspace" : "About this preview"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
          {requestError && !modal && (
            <div className="workspace-error" role="alert">
              {requestError}
              <button
                onClick={() => {
                  setRequestError("");
                  void Promise.all([refreshWorkspace(), conversations.refresh()]);
                }}
              >
                Refresh workspace
              </button>
            </div>
          )}
          <div className="preview-strip">
            <span>
              <span className="preview-spark">✳</span>{" "}
              {live
                ? workspace?.ai.syntheticData
                  ? "Synthetic development · OpenRouter"
                  : workspace?.ai.enabled
                  ? "Private workspace · OpenRouter configured"
                  : "Private workspace · context retrieval"
                : "Design preview · your connected world."}
            </span>
            <span className="preview-detail">
              {live
                ? workspace?.ai.enabled
                  ? workspace?.preferences.useMemory ? "Your message + approved context are sent to the model" : "Your message + eligible conversation context are sent to the model"
                  : "Add provider settings to enable AI answers"
                : "Interactive sample data · AI services are not connected"}
            </span>
            <button onClick={() => setModal({ type: "help" })}>
              {live ? "How it works" : "Explore the preview"}
              <ArrowRight size={13} />
            </button>
          </div>

          {live && workspace?.ai.syntheticData && (
            <div className="synthetic-banner" role="status">
              <Sparkles size={16} />
              <p>
                <strong>Synthetic development.</strong> Use fictional names and
                facts. Test inputs are sent to OpenRouter/NVIDIA and may be
                logged.
              </p>
            </div>
          )}

          {view === "assistant" && (
            <div className="assistant-layout">
              <main className="assistant-main" id="main-content">
                {live&&workspace&&!workspace.preferences.onboardingDismissed&&<GettingStarted progress={workspace.onboarding} memoryEnabled={workspace.preferences.useMemory} hasPending={pending.length>0} busy={!!busy||mutating||!!extracting} onStep={step=>void guideStep(step)} onDismiss={()=>void savePreferences({onboardingDismissed:true}).catch(e=>setRequestError(e.message))} onSettings={()=>navigate("settings")}/>}
                {chat.length === 0 ? (
                  <>
                    <div className="greeting">
                      <span className="eyebrow">
                        A LITTLE CONTEXT GOES A LONG WAY
                      </span>
                      <h1>
                        Welcome back, {user.shortName}
                        <span className="greeting-dot">.</span>
                      </h1>
                      <p>Your plans. Your people. A little less explaining.</p>
                    </div>
                    <section className="welcome-card">
                      <div>
                        <span className="welcome-tag">
                          <span />
                          {live
                            ? "YOUR CONTEXT, CONNECTED"
                            : "YOUR PERSONAL AI"}
                        </span>
                        <h2>
                          Where would you like
                          <br />
                          to <em>pick up?</em>
                        </h2>
                        <p>
                          Bring your own context. Connect the pieces
                          <br className="desktop-break" /> that matter, at your
                          own pace.
                        </p>
                      </div>
                      <NetworkArt
                        user={user}
                        people={people.map((p) => ({
                          ...p,
                          role: getRelation(p.id),
                        }))}
                      />
                    </section>
                    <div className="prompt-grid">
                      <button
                        onClick={() =>
                          sendQuestion(
                            userId === "ahmed"
                              ? "What should my son consider for his next career step?"
                              : "Help me think through my next career step."
                          )
                        }
                      >
                        <span className="prompt-icon green">
                          <Lightbulb size={18} />
                        </span>
                        <strong>Think through my next step</strong>
                        <span>
                          Build on what matters to you
                          <ArrowUpRight size={15} />
                        </span>
                      </button>
                      <button
                        onClick={() =>
                          sendQuestion(
                            userId === "ahmed"
                              ? "What context has my son shared with me?"
                              : "What context have my connections shared with me?"
                          )
                        }
                      >
                        <span className="prompt-icon sand">
                          <Users size={18} />
                        </span>
                        <strong>Think together</strong>
                        <span>
                          Use context shared with you
                          <ArrowUpRight size={15} />
                        </span>
                      </button>
                      <button
                        onClick={() =>
                          sendQuestion(
                            "What do you remember about my goals and projects?"
                          )
                        }
                      >
                        <span className="prompt-icon lilac">
                          <History size={18} />
                        </span>
                        <strong>Pick up a thought</strong>
                        <span>
                          Find a detail from your world
                          <ArrowUpRight size={15} />
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="conversation">
                    {live && conversations.page?.beforeSequence && <button className="text-button older-messages" disabled={conversations.changing} onClick={() => void conversations.older()}><History size={13}/>Load earlier messages</button>}
                    <div className="conversation-heading">
                      <span className={live ? "saved-conversation-title" : "eyebrow"} title={live ? conversations.page?.conversation.title : undefined}>{live ? conversations.page?.conversation.title : "YOUR CONVERSATION"}</span>
                      <button
                        className="text-button"
                        disabled={busy !== null || !!extracting}
                        onClick={() => void startConversation()}
                      >
                        <Plus size={14} />
                        Start fresh
                      </button>
                    </div>
                    {chat.map((message) => (
                      <article
                        key={message.id}
                        className={`message ${message.role}`}
                      >
                        <div className="message-avatar">
                          {message.role === "user" ? (
                            <Avatar person={user} size="small" />
                          ) : (
                            <span className="assistant-avatar">
                              <Mark small />
                            </span>
                          )}
                        </div>
                        <div className="message-content">
                          <div className="message-author">
                            {message.role === "user"
                              ? user.shortName
                              : "ConnectedMind"}
                            {message.role === "assistant" && (
                              <span className="sample-response">
                                {live
                                  ? message.failed ? "Reply failed" : message.mode === "ai"
                                    ? "AI answer · " + message.model
                                    : "Context retrieval"
                                  : "Sample response"}
                              </span>
                            )}
                          </div>
                          {message.role === "assistant" && !message.failed ? <AssistantMarkdown text={message.text}/> : <p>{message.text}</p>}
                          {message.timings && <ResponseDetails timings={message.timings}/>}
                          {message.failed && message.turnId === conversations.page?.turns.at(-1)?.id && <button className="button small outline retry-reply" disabled={busy !== null || mutating || !!extracting} onClick={() => void conversations.retry(message.turnId!)}><RefreshCw size={13}/>Retry reply</button>}
                          {message.historyAllowed === false && <p className="history-notice">This reply's context has changed. It stays in your history and will be excluded from follow-up context.</p>}
                          {message.history?.omitted && <p className="history-notice">Some earlier turns were left out because their context changed or the conversation limit was reached.</p>}
                          {message.history?.summaryUsed&&<p className="conversation-summary-note">A private summary of {message.history.summarizedTurns} earlier turns helped this reply.</p>}
                          {message.history?.notice&&<p className="history-notice">{message.history.notice}</p>}
                          {message.retrieval && (
                            <div className="memory-retrieval">
                              <span>
                                {message.retrieval.mode === "hybrid"
                                  ? "Semantic + keyword memory matching"
                                  : "Keyword memory matching"}
                                {message.retrieval.reranked
                                  ? " · relevance reranked"
                                  : ""}
                              </span>
                              {message.retrieval.notices.map((notice) => (
                                <small key={notice}>{notice}</small>
                              ))}
                            </div>
                          )}
                          {live &&
                            workspace?.ai.enabled &&
                            message.role === "user" && (
                              <div className="message-memory-actions">
                                <button
                                  className="text-button"
                                  disabled={
                                    busy !== null ||
                                    mutating ||
                                    !!extracting ||
                                    extracted[message.id] || message.extractionComplete || !message.saved
                                  }
                                  onClick={() => void findMemories(message)}
                                >
                                  <Sparkles size={13} />
                                  {extracting === message.id
                                    ? "Finding memories…"
                                    : extracted[message.id] || message.extractionComplete
                                    ? "Checked for memories"
                                    : "Find memories in this message"}
                                </button>
                                {pending.length > 0 && (
                                  <button
                                    className="text-button"
                                    onClick={showMemoryReview}
                                  >
                                    Review suggestions
                                    <ArrowRight size={13} />
                                  </button>
                                )}
                              </div>
                            )}
                          {message.facts && message.facts.length > 0 && (
                            <>
                              <div className="response-facts">
                                {message.facts.map((fact, i) => (
                                  <div key={fact.id}>
                                    <span className="source-number">
                                      {message.sourceIds?.[i] ?? i + 1}
                                    </span>
                                    <p>
                                      {fact.text}
                                      <small>
                                        {PEOPLE[fact.ownerId]?.shortName ??
                                          "Connection"}{" "}
                                        · {fact.category} · version{" "}
                                        {fact.version}
                                      </small>
                                    </p>
                                  </div>
                                ))}
                              </div>
                              {!live && (
                                <p className="response-guidance">
                                  A useful next step is to compare your options
                                  against these priorities and identify what
                                  information is still missing.
                                </p>
                              )}
                              <div className="answer-provenance">
                                <ShieldCheck size={13} />
                                {message.facts.length}{" "}
                                {message.facts.length === 1
                                  ? "source"
                                  : "sources"}{" "}
                                · permission checked for this answer
                              </div>
                            </>
                          )}
                        </div>
                      </article>
                    ))}
                    {busy === userId && (
                      <div className="thinking">
                        <Mark small />
                        <span>
                          {waitingForPreparation ? "Finishing memory preparation" : ({ preparing: "Preparing the conversation", searching: "Finding relevant memories", ranking: "Checking relevance", answering: "Writing your answer", saving: "Saving your reply" }[conversations.page?.turns.at(-1)?.progressStage ?? "preparing"])}
                          <span className="thinking-dots">…</span>
                        </span>
                      </div>
                    )}
                    <div ref={messageEnd} />
                  </div>
                )}
                <form
                  className="composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendQuestion(question);
                  }}
                >
                  <label className="sr-only" htmlFor="question">
                    Message your assistant
                  </label>
                  <textarea
                    id="question"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={
                      userId === "ahmed"
                        ? "Ask about your son’s plans, or your own next step…"
                        : "Ask about your plans, your people, or your next step…"
                    }
                    rows={2}
                    maxLength={2000}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        sendQuestion(question);
                      }
                    }}
                  />
                  <div className="composer-controls">
                    <div className="composer-tools">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label="Add a personal memory"
                        onClick={() => setModal({ type: "add" })}
                      >
                        <Plus size={19} />
                      </button>
                      <span className="control-divider" />
                      <div className="scope-container">
                        <button
                          className="scope-button"
                          type="button"
                          aria-expanded={scopeOpen}
                          onClick={() => setScopeOpen(!scopeOpen)}
                        >
                          <Link2 size={14} />
                          {contextScope === "all"
                            ? "My context + connections"
                            : "My context + " +
                              (PEOPLE[contextScope]?.shortName ?? "connection")}
                          <ChevronDown size={12} />
                        </button>
                        {scopeOpen && (
                          <div className="scope-menu">
                            <button
                              type="button"
                              onClick={() => {
                                setContextScope("all");
                                setScopeOpen(false);
                              }}
                            >
                              All available context
                              {contextScope === "all" && <Check size={14} />}
                            </button>
                            {people.map((p) => (
                              <button
                                type="button"
                                key={p.id}
                                onClick={() => {
                                  setContextScope(p.id);
                                  setScopeOpen(false);
                                }}
                              >
                                My context + {p.shortName}
                                {contextScope === p.id && <Check size={14} />}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      className="send-button"
                      type="submit"
                      aria-label="Send message"
                      disabled={
                        !question.trim() || busy !== null || !!extracting
                      }
                    >
                      <ArrowUp size={19} />
                    </button>
                  </div>
                </form>
                <div className="composer-note">
                  <LockKeyhole size={11} />
                  Only confirmed memories and approved shared context are used.
                  {" "}
                  {live ? "Conversations are saved privately. Recent turns help with follow-up questions." : "Sample chat stays in this page."}
                </div>
                {live && workspace?.ai.enabled && <div className="chat-preferences">{workspace.preferences.useMemory&&workspace.ai.rerankAvailable && <label><input type="checkbox" checked={rerankEnabled} onChange={event => setRerankEnabled(event.target.checked)}/>Extra relevance check <span>may take longer</span></label>}{!workspace.preferences.useMemory?<span role="status">Saved memory use is off</span>:preparation.progress?.enabled && <span role="status">{preparation.running ? "Preparing memory search…" : preparation.progress.pending ? `${preparation.progress.indexed} of ${preparation.progress.total} memories prepared` : "Memory search ready"}{preparation.progress.notice && <small>{preparation.progress.notice}</small>}</span>}</div>}
                {chat.length === 0 && (
                  <>
                    <section className="recent-section">
                      <div className="section-heading">
                        <h3>Recently in your world</h3>
                        <button
                          className="text-button muted"
                          onClick={() => navigate("activity")}
                        >
                          All activity
                          <ArrowRight size={14} />
                        </button>
                      </div>
                      {state.activities
                        .filter((a) => a.ownerId === userId)
                        .slice(0, 2)
                        .map((a) => (
                          <button
                            key={a.id}
                            className="recent-row"
                            onClick={() =>
                              a.type === "memory"
                                ? showMemoryReview()
                                : navigate("activity")
                            }
                          >
                            <span
                              className={`event-icon ${
                                a.type === "memory" ? "green" : "sand"
                              }`}
                            >
                              {a.type === "memory" ? (
                                <Lightbulb size={17} />
                              ) : (
                                <Link2 size={17} />
                              )}
                            </span>
                            <span>
                              <strong>{a.title}</strong>
                              <small>{a.detail}</small>
                            </span>
                            <ChevronRight size={15} />
                          </button>
                        ))}
                    </section>
                    {pending.length > 0 && (
                      <button
                        className="review-nudge"
                        onClick={showMemoryReview}
                      >
                        <span>
                          <Sparkles size={17} />
                          <strong>
                            {pending.length} memories are waiting for your say.
                          </strong>
                          <span>You’re always in the loop.</span>
                        </span>
                        <ArrowRight size={17} />
                      </button>
                    )}
                  </>
                )}
              </main>
              <aside className="context-panel">
                <div className="context-title">
                  <span className="eyebrow">YOUR CONTEXT</span>
                  <ShieldCheck size={16} />
                </div>
                <h2>A clearer picture.</h2>
                <p className="context-intro">
                  A little of what your assistant can draw on when it’s
                  relevant.
                </p>
                <div className="context-summary">
                  <span className="context-summary-icon">
                    <Layers3 size={18} />
                  </span>
                  <div>
                    <strong>{confirmed.length} personal memories</strong>
                    <small>Private until you choose to share</small>
                  </div>
                  <Check size={15} />
                </div>
                <div className="context-category-list">
                  {CATEGORIES.filter((cat) =>
                    confirmed.some((m) => m.category === cat)
                  )
                    .slice(0, 4)
                    .map((cat) => {
                      const Icon = CATEGORY_ICONS[cat];
                      return (
                        <button
                          key={cat}
                          onClick={() => {
                            setFilter(cat);
                            navigate("memory");
                          }}
                        >
                          <span>
                            <Icon size={15} />
                            {cat}
                          </span>
                          <span>
                            {confirmed.filter((m) => m.category === cat).length}
                            <ChevronRight size={12} />
                          </span>
                        </button>
                      );
                    })}
                </div>
                <button
                  className="context-link"
                  onClick={() => {
                    setFilter("All memories");
                    navigate("memory");
                  }}
                >
                  Explore your memory
                  <ArrowUpRight size={14} />
                </button>
                <div className="context-divider" />
                <div className="section-heading compact">
                  <h3>Shared with you</h3>
                  <span>{received.length}</span>
                </div>
                {people.map((person) => {
                  const count = received.filter(
                    (f) => f.ownerId === person.id
                  ).length;
                  return (
                    <button
                      className="shared-person"
                      key={person.id}
                      onClick={() => {
                        setFilter("Shared with me");
                        navigate("memory");
                      }}
                    >
                      <Avatar person={person} size="small" />
                      <div>
                        <strong>
                          {person.shortName}
                          <span>{getRelation(person.id)}</span>
                        </strong>
                        <small>
                          {count
                            ? count +
                              " approved " +
                              (count === 1 ? "memory" : "memories")
                            : "No context shared yet"}
                        </small>
                      </div>
                      <ArrowDownLeft size={14} />
                    </button>
                  );
                })}
                <div className="context-assurance">
                  <span className="assurance-symbol">
                    <ShieldCheck size={19} />
                  </span>
                  <h4>Connection isn’t permission.</h4>
                  <p>
                    Everyone chooses what their assistant can share. You can
                    change your mind, anytime.
                  </p>
                  <button onClick={() => setModal({ type: "help" })}>
                    Understand your controls
                    <ArrowUpRight size={12} />
                  </button>
                </div>
                <div className="context-footer">
                  <span className="status-dot" />A quieter kind of connected.
                </div>
              </aside>
            </div>
          )}

          {view === "memory" && (
            <main className="page-content">
              <div className="page-heading">
                <div>
                  <span className="eyebrow">YOUR PERSONAL KNOWLEDGE</span>
                  <h1>A little more remembered.</h1>
                  <p>
                    The things that make your context yours. Reviewed by you,
                    shared on your terms.
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setModal({ type: "add" })}
                >
                  <Plus size={16} />
                  Add a memory
                </button>
              </div>
              {live&&workspace&&workspace.preferences.useMemory&&!workspace.preferences.onboardingDismissed&&workspace.onboarding.memoryReviewedAt&&!workspace.onboarding.recallAt&&<div className="onboarding-next"><div><strong>A memory is ready for your next conversation.</strong><p>Start a fresh chat and ask what you shared before.</p></div><button className="button outline" disabled={!!busy||mutating} onClick={()=>void guideStep(2)}>Try recall in a new chat<ArrowUpRight size={14}/></button></div>}
              {pending.length > 0 && (
                <div className="review-banner">
                  <span className="review-banner-icon">
                    <Sparkles size={20} />
                  </span>
                  <div>
                    <strong>{pending.length} new thoughts. Your call.</strong>
                    <p>
                      Review what could become part of your memory. Nothing is
                      shared automatically.
                    </p>
                  </div>
                  <button
                    className="button small outline"
                    onClick={() => setFilter("Needs review")}
                  >
                    Review memories
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}
              <div className="collection-toolbar">
                <div className="tabs">
                  {["All memories", "Needs review", "Shared with me"].map(
                    (tab) => (
                      <button
                        key={tab}
                        className={filter === tab ? "selected" : ""}
                        onClick={() => setFilter(tab)}
                      >
                        {tab}
                        {tab === "Needs review" && pending.length > 0 && (
                          <span>{pending.length}</span>
                        )}
                      </button>
                    )
                  )}
                </div>
                <label className="search-field">
                  <Search size={15} />
                  <input
                    ref={searchRef}
                    aria-label="Search memories"
                    placeholder="Find a memory…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      className="subtle-icon"
                      aria-label="Clear search"
                      onClick={() => setSearch("")}
                    >
                      <X size={13} />
                    </button>
                  )}
                </label>
              </div>
              {filter !== "Shared with me" && (
                <div className="category-filters">
                  {["All", ...CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      className={
                        filter === cat ||
                        (cat === "All" &&
                          ["All memories", "Needs review"].includes(filter))
                          ? "selected"
                          : ""
                      }
                      onClick={() =>
                        setFilter(cat === "All" ? "All memories" : cat)
                      }
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
              {filter === "Shared with me" ? (
                <div className="memory-grid">
                  {received
                    .filter((f) =>
                      f.text.toLowerCase().includes(search.toLowerCase())
                    )
                    .map((f) => (
                      <article className="memory-card" key={f.id}>
                        <div className="memory-card-top">
                          <Pill tone="green">
                            <Link2 size={11} />
                            Shared with you
                          </Pill>
                          <span className="version-label">v{f.version}</span>
                        </div>
                        <p className="memory-fact">{f.text}</p>
                        <div className="memory-card-bottom">
                          <span className="source-owner">
                            <Avatar person={PEOPLE[f.ownerId]} size="tiny" />
                            {PEOPLE[f.ownerId].shortName}
                          </span>
                          <span>{f.category}</span>
                        </div>
                        <div className="shared-source-note">
                          {f.source}. Original source stays private.
                        </div>
                      </article>
                    ))}
                  {received.length === 0 && (
                    <div className="empty-state">
                      <ShieldCheck size={25} />
                      <h3>No shared context yet</h3>
                      <p>
                        Your connections decide which memories to make
                        available.
                      </p>
                      <button
                        className="button outline"
                        onClick={() => navigate("people")}
                      >
                        See your people
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="memory-grid">
                  {own
                    .filter((m) =>
                      filter === "Needs review"
                        ? m.status === "suggested"
                        : filter === "All memories" || m.category === filter
                    )
                    .filter((m) =>
                      current(m)
                        .text.toLowerCase()
                        .includes(search.toLowerCase())
                    )
                    .map((memory) => {
                      const Icon = CATEGORY_ICONS[memory.category];
                      const grants = state.grants.filter(
                        (g) =>
                          g.active &&
                          g.ownerId === userId &&
                          g.memoryId === memory.id &&
                          (!g.expiresAt || Date.parse(g.expiresAt) > Date.now())
                      );
                      const unpublished = grants.some(
                        (g) => g.version < current(memory).number
                      );
                      return (
                        <article
                          key={memory.id}
                          className={`memory-card ${
                            memory.status === "suggested" ? "suggested" : ""
                          }`}
                        >
                          <div className="memory-card-top">
                            <span
                              className={`category-label ${memory.category.toLowerCase()}`}
                            >
                              <Icon size={13} />
                              {memory.category}
                            </span>
                            <button
                              className="icon-button tiny"
                              aria-label={
                                "Edit memory: " +
                                current(memory).text.slice(0, 35)
                              }
                              onClick={() => setModal({ type: "edit", memory })}
                            >
                              <Pencil size={14} />
                            </button>
                          </div>
                          <p className="memory-fact">{current(memory).text}</p>
                          {unpublished && (
                            <span className="unpublished-note">
                              <span />
                              You have an unpublished update
                            </span>
                          )}
                          <div className="memory-card-bottom">
                            {memory.status === "suggested" ? (
                              <Pill tone="amber">
                                <Sparkles size={11} />
                                Needs your review
                              </Pill>
                            ) : grants.length ? (
                              <span className="shared-label">
                                <Link2 size={12} />
                                Shared with{" "}
                                {grants
                                  .map((g) => PEOPLE[g.recipientId].shortName)
                                  .join(", ")}
                              </span>
                            ) : (
                              <span className="private-label">
                                <LockKeyhole size={12} />
                                Only you
                              </span>
                            )}
                            <span>{dateLabel(current(memory).createdAt)}</span>
                          </div>
                          {memory.status === "suggested" && (
                            <div className="suggestion-actions">
                              <button
                                onClick={() => {
                                  if (live) {
                                    void mutate(
                                      {
                                        type: "memory.confirm",
                                        id: memory.id,
                                        expectedVersion: current(memory).number,
                                      },
                                      "Memory confirmed.",
                                      false
                                    );
                                    return;
                                  }
                                  setState((p) =>
                                    confirmMemory(p, userId, memory.id)
                                  );
                                  notify(
                                    "Memory confirmed. It stays private until you choose to share."
                                  );
                                }}
                              >
                                <Check size={14} />
                                Keep this memory
                              </button>
                              <button
                                aria-label="Dismiss suggested memory"
                                onClick={() => {
                                  if (live) {
                                    void mutate(
                                      { type: "memory.archive", id: memory.id },
                                      "Memory archived.",
                                      false
                                    );
                                    return;
                                  }
                                  setState((p) =>
                                    archiveMemory(p, userId, memory.id)
                                  );
                                  notify("Suggestion dismissed.");
                                }}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                </div>
              )}
              {(filter === "Shared with me"
                ? received.filter((f) =>
                    f.text.toLowerCase().includes(search.toLowerCase())
                  )
                : own.filter(
                    (m) =>
                      (filter === "Needs review"
                        ? m.status === "suggested"
                        : filter === "All memories" || m.category === filter) &&
                      current(m)
                        .text.toLowerCase()
                        .includes(search.toLowerCase())
                  )
              ).length === 0 &&
                (received.length > 0 || filter !== "Shared with me") && (
                  <div className="empty-state">
                    <Search size={24} />
                    <h3>{filter==="Needs review"&&pending.length===0?"You're all caught up.":"No memories here yet"}</h3>
                    <p>{filter==="Needs review"&&pending.length===0?"Your confirmed memories are in All memories.":"Try another category or add a thought of your own."}</p>
                    <button
                      className="button outline"
                      onClick={() => {
                        setSearch("");
                        setFilter("All memories");
                      }}
                    >
                      See all memories
                    </button>
                  </div>
                )}
              <div className="page-footnote">
                <ShieldCheck size={13} />A connection never shares a memory on
                its own. You make that choice.
              </div>
            </main>
          )}

          {view === "people" && (
            <main className="page-content">
              <div className="page-heading">
                <div>
                  <span className="eyebrow">MEANINGFUL CONNECTIONS</span>
                  <h1>The people in your world.</h1>
                  <p>
                    Separate minds. Shared understanding. Always with
                    permission.
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setModal({ type: "invite" })}
                >
                  <Plus size={16} />
                  Invite someone
                </button>
              </div>
              <div className="people-intro">
                <span className="intro-icon">
                  <Network size={25} />
                </span>
                <div>
                  <strong>
                    Good context starts with a trusted connection.
                  </strong>
                  <p>
                    Accepting a connection opens a door. Sharing a memory is a
                    separate choice.
                  </p>
                </div>
                <ShieldCheck size={23} />
              </div>
              <div className="people-grid">
                {people.map((person) => {
                  const outgoing = visibleGrants(state, userId, person.id),
                    incoming = received.filter((f) => f.ownerId === person.id);
                  const stale = outgoing.some((g) => {
                    const m = state.memories.find((m) => m.id === g.memoryId);
                    return m && current(m).number > g.version;
                  });
                  return (
                    <article className="person-card" key={person.id}>
                      <div className="person-card-header">
                        <Avatar person={person} size="large" />
                        <Pill tone="green">
                          <span className="status-dot" />
                          Connected
                        </Pill>
                      </div>
                      <h2>{person.name}</h2>
                      <span className="person-relation">
                        {getRelation(person.id)}
                        <span>·</span>Mutually accepted connection
                      </span>
                      <div className="person-sharing">
                        <div>
                          <span>
                            <ArrowUpRight size={15} />
                            You share
                          </span>
                          <strong>
                            {outgoing.length}{" "}
                            {outgoing.length === 1 ? "memory" : "memories"}
                          </strong>
                        </div>
                        <div>
                          <span>
                            <ArrowDownLeft size={15} />
                            Shared with you
                          </span>
                          <strong>
                            {incoming.length}{" "}
                            {incoming.length === 1 ? "memory" : "memories"}
                          </strong>
                        </div>
                      </div>
                      <div className="shared-categories">
                        {[
                          ...new Set(
                            outgoing
                              .map(
                                (g) =>
                                  state.memories.find(
                                    (m) => m.id === g.memoryId
                                  )?.category
                              )
                              .filter(Boolean)
                          ),
                        ].map((cat) => (
                          <Pill key={cat}>{cat}</Pill>
                        ))}
                        {outgoing.length === 0 && (
                          <span className="muted-copy">
                            Your personal context is private.
                          </span>
                        )}
                      </div>
                      {stale && (
                        <div className="person-update">
                          <span />A memory has changed. Review before sharing.
                        </div>
                      )}
                      <button
                        className="button outline full-width"
                        onClick={() =>
                          setModal({
                            type: "share",
                            person,
                            revision:
                              workspace?.sharingRevisions[person.id] ?? 0,
                          })
                        }
                      >
                        Manage what you share
                        <ArrowRight size={15} />
                      </button>
                      {live && (
                        <button
                          className="text-button danger disconnect-button"
                          onClick={() =>
                            setModal({
                              type: "disconnect",
                              person,
                              id: state.connections.find(
                                (c) =>
                                  (c.a === userId && c.b === person.id) ||
                                  (c.b === userId && c.a === person.id)
                              )!.id!,
                            })
                          }
                        >
                          End connection
                        </button>
                      )}
                    </article>
                  );
                })}
                <button
                  className="invite-card"
                  onClick={() => setModal({ type: "invite" })}
                >
                  <span>
                    <Plus size={24} />
                  </span>
                  <h3>Make room for someone.</h3>
                  <p>
                    A parent, a friend, a mentor.
                    <br />A little context can go a long way.
                  </p>
                  <strong>
                    Invite a connection
                    <ArrowUpRight size={14} />
                  </strong>
                </button>
              </div>
              {state.invitations.filter((i) => i.ownerId === userId).length >
                0 && (
                <section className="pending-invitations">
                  <h3>
                    {live ? "Pending invitations" : "Preview invitations"}
                  </h3>
                  {state.invitations
                    .filter((i) => i.ownerId === userId)
                    .map((invite) => (
                      <div key={invite.id}>
                        <Mail size={17} />
                        <span>
                          {invite.email}
                          <small>
                            {invite.relationship} ·{" "}
                            {live
                              ? invite.delivery === "sent"
                                ? "Sent to local inbox"
                                : invite.delivery === "failed"
                                ? "Email delivery failed · invite again to retry"
                                : "Preparing email"
                              : "No email sent"}
                          </small>
                        </span>
                        <Pill>Pending</Pill>
                      </div>
                    ))}
                </section>
              )}
              <div className="page-footnote">
                <LockKeyhole size={13} />
                The other person’s private memories are never included in a
                connection.
              </div>
            </main>
          )}

          {view === "activity" && (
            <main className="page-content activity-page">
              <div className="page-heading">
                <div>
                  <span className="eyebrow">A LITTLE MORE TRANSPARENCY</span>
                  <h1>Your context, accounted for.</h1>
                  <p>
                    See what changed, what you shared, and when your shared
                    context was used.
                  </p>
                </div>
                <Pill tone="green">
                  <ShieldCheck size={12} />
                  You’re in control
                </Pill>
              </div>
              <div className="tabs activity-tabs">
                {["All activity", "Sharing", "Memory", "Context use"].map(
                  (tab) => (
                    <button
                      key={tab}
                      className={activityFilter === tab ? "selected" : ""}
                      onClick={() => setActivityFilter(tab)}
                    >
                      {tab}
                    </button>
                  )
                )}
              </div>
              <div className="timeline">
                {state.activities
                  .filter((a) => a.ownerId === userId)
                  .filter(
                    (a) =>
                      activityFilter === "All activity" ||
                      (activityFilter === "Sharing"
                        ? a.type === "sharing"
                        : activityFilter === "Memory"
                        ? a.type === "memory"
                        : a.type === "access")
                  )
                  .map((item) => (
                    <article className="timeline-item" key={item.id}>
                      <span
                        className={`event-icon ${
                          item.type === "memory"
                            ? "green"
                            : item.type === "sharing"
                            ? "lilac"
                            : "sand"
                        }`}
                      >
                        {item.type === "memory" ? (
                          <Layers3 size={17} />
                        ) : item.type === "sharing" ? (
                          <Link2 size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </span>
                      <div>
                        <span className="timeline-type">
                          {item.type === "access"
                            ? "CONTEXT USE"
                            : item.type.toUpperCase()}
                        </span>
                        <h3>{item.title}</h3>
                        <p>{item.detail}</p>
                      </div>
                      <time dateTime={item.createdAt}>
                        {dateLabel(item.createdAt)}
                      </time>
                    </article>
                  ))}
              </div>
              {state.activities
                .filter((a) => a.ownerId === userId)
                .filter(
                  (a) =>
                    activityFilter === "All activity" ||
                    a.type ===
                      (activityFilter === "Sharing"
                        ? "sharing"
                        : activityFilter === "Memory"
                        ? "memory"
                        : "access")
                ).length === 0 && (
                <div className="empty-state">
                  <Clock3 size={26} />
                  <h3>A quiet start.</h3>
                  <p>Activity will appear here as your context grows.</p>
                </div>
              )}
              <div className="activity-explainer">
                <ShieldCheck size={19} />
                <p>
                  This view shows use of <strong>your shared context</strong>.
                  Your connections’ private questions stay private.
                </p>
              </div>
            </main>
          )}
          {live&&workspace&&view==="settings"&&<AccountSettings workspace={workspace} onSave={savePreferences} onShowGuide={()=>navigate("assistant")} deletingBlocked={!!busy||!!extracting||preparation.running} onDelete={async(password,confirmation)=>{await preparation.wait();await request("/api/account/delete",{password,confirmation});window.location.replace("/sign-in");}}/>}
          <footer className="app-footer">
            <span>Thoughtfully connected.</span>
            <span>
              {live ? "Local workspace" : "Local design preview"}
              <span>·</span>
              {live ? "Saved in your database" : "Sample people and memories"}
              {live ? (
                <button
                  onClick={() => void refreshWorkspace()}
                  aria-label="Refresh workspace"
                >
                  <RefreshCw size={12} />
                </button>
              ) : (
                <button
                  onClick={() => setModal({ type: "reset" })}
                  aria-label="Reset sample data"
                >
                  <RefreshCw size={12} />
                </button>
              )}
            </span>
          </footer>
        </div>
        {modal?.type === "add" && (
          <MemoryDialog
            title="A thought worth remembering."
            onClose={() => setModal(null)}
            onSave={(text, category) => {
              if (live) {
                void mutate(
                  { type: "memory.add", text, category },
                  "Memory saved to your private space."
                );
                return;
              }
              setState((p) => addMemory(p, userId, text, category));
              setModal(null);
              notify("Memory added to your private space.");
            }}
          />
        )}
        {modal?.type === "rename-chat" && <RenameConversationDialog title={modal.title} busy={conversations.changing} onClose={() => setModal(null)} onSave={async title => { if (await conversations.rename(modal.id, title)) { setModal(null); notify("Conversation renamed."); } }}/>} 
        {modal?.type === "delete-chat" && <Dialog title="Delete this conversation?" eyebrow="PRIVATE CHAT HISTORY" onClose={() => setModal(null)}><p className="dialog-lead">“{modal.title}” and its messages will be deleted. Your saved memories stay in Memory.</p><div className="dialog-actions"><button className="button outline" disabled={conversations.changing} onClick={() => setModal(null)}>Keep conversation</button><button className="button danger-solid" disabled={conversations.changing} onClick={async () => { if (await conversations.remove(modal.id)) { setModal(null); setQuestion(""); notify("Conversation deleted. Saved memories were kept."); } }}>Delete conversation</button></div></Dialog>}
        {modal?.type === "source-message" && <SourceMessageDialog conversationId={modal.conversationId} messageId={modal.messageId} request={request} onClose={() => setModal(null)} onOpen={() => { void conversations.open(modal.conversationId); setModal(null); navigate("assistant"); }}/>} 
        {modal?.type === "edit" && (
          <MemoryDialog
            key={modal.memory.id}
            title={
              modal.memory.status === "suggested"
                ? "Does this sound like you?"
                : "Keep your context current."
            }
            memory={modal.memory}
            related={confirmed}
            ownerId={userId}
            onMerge={live && modal.memory.status === "suggested" ? (target, text) => { void mutate({ type: "memory.mergeSuggestion", suggestionId: modal.memory.id, targetId: target.id, expectedSuggestionVersion: current(modal.memory).number, expectedTargetVersion: current(target).number, text }, "Existing memory updated privately. Shared copies keep their approved version."); } : undefined}
            onViewSource={live && modal.memory.sourceConversationId && modal.memory.sourceMessageId ? () => setModal({ type: "source-message", conversationId: modal.memory.sourceConversationId!, messageId: modal.memory.sourceMessageId! }) : undefined}
            onClose={() => setModal(null)}
            onSave={(text, category) => {
              const id = modal.memory.id;
              if (live) {
                void mutate(
                  {
                    type: "memory.update",
                    id,
                    text,
                    expectedVersion: current(modal.memory).number,
                    confirm: modal.memory.status === "suggested",
                    ...(modal.memory.status === "suggested"
                      ? { category }
                      : {}),
                  },
                  "Memory saved privately. Existing shares keep their approved version."
                );
                return;
              }
              setState((p) => {
                const next = updateMemory(p, userId, id, text);
                return modal.memory.status === "suggested"
                  ? confirmMemory(next, userId, id)
                  : next;
              });
              setModal(null);
              notify(
                "Memory saved. Existing shares keep their approved version until you publish an update."
              );
            }}
            onRemove={() => {
              if (live) {
                void mutate(
                  { type: "memory.archive", id: modal.memory.id },
                  "Memory archived and its future access stopped."
                );
                return;
              }
              setState((p) => archiveMemory(p, userId, modal.memory.id));
              setModal(null);
              notify("Memory removed from active context and future sharing.");
            }}
          />
        )}
        {modal?.type === "share" && (
          <SharingDialog
            state={state}
            owner={userId}
            person={modal.person}
            onClose={() => setModal(null)}
            onPublish={(ids, days, selections) => {
              if (live) {
                void mutate(
                  {
                    type: "sharing.publish",
                    recipientId: modal.person.id,
                    selections: selections ?? [],
                    days: days ?? 30,
                    expectedRevision: modal.revision ?? 0,
                  },
                  "Sharing updated. Only the versions you reviewed are available."
                );
                return;
              }
              setState((p) =>
                publishSharing(p, userId, modal.person.id, ids, days)
              );
              setModal(null);
              notify(
                "Sharing updated. Only the exact memory versions you selected are available."
              );
            }}
            onRevoke={() => {
              if (live) {
                void mutate(
                  { type: "sharing.revoke", recipientId: modal.person.id },
                  "Future access stopped. Earlier disclosures cannot be recalled."
                );
                return;
              }
              setState((p) => revokeAccess(p, userId, modal.person.id));
              setModal(null);
              notify(
                "Future access stopped. Information already disclosed cannot be recalled."
              );
            }}
          />
        )}
        {modal?.type === "invite" && (
          <InviteDialog
            onClose={() => setModal(null)}
            onInvite={(email, relationship) => {
              if (live) {
                void mutate(
                  { type: "invitation.create", email, relationship },
                  "Invitation sent to your local inbox."
                ).then((ok) => {
                  if (ok) navigate("people");
                });
                return;
              }
              setState((p) => addInvitation(p, userId, email, relationship));
              setModal(null);
              navigate("people");
              notify("Preview invitation created. No email has been sent.");
            }}
          />
        )}
        {modal?.type === "disconnect" && (
          <Dialog
            title={"End your connection with " + modal.person.shortName + "?"}
            eyebrow="CONNECTION CONTROLS"
            onClose={() => setModal(null)}
          >
            <p className="dialog-lead">
              Future access stops in both directions. Your private memories stay
              in your workspace. Earlier disclosures cannot be recalled.
            </p>
            <div className="dialog-actions">
              <button className="button outline" onClick={() => setModal(null)}>
                Keep connection
              </button>
              <button
                className="button danger-solid"
                onClick={() =>
                  void mutate(
                    { type: "connection.disconnect", id: modal.id },
                    "Connection ended. Future access has stopped in both directions."
                  )
                }
              >
                End connection
              </button>
            </div>
          </Dialog>
        )}
        {modal?.type === "help" && (
          <Dialog
            title="A little less explaining."
            eyebrow="WELCOME TO CONNECTEDMIND"
            onClose={() => setModal(null)}
          >
            <p className="dialog-lead">
              A personal AI memory network, built around the people in your life
              and the context you choose to share.
            </p>
            <div className="help-steps">
              <div>
                <span>1</span>
                <p>
                  <strong>Your own space.</strong> Keep, correct, and organize
                  what your assistant remembers.
                </p>
              </div>
              <div>
                <span>2</span>
                <p>
                  <strong>Connect on your terms.</strong> Review the exact facts
                  a trusted person can use.
                </p>
              </div>
              <div>
                <span>3</span>
                <p>
                  <strong>Let context grow.</strong> Publish updates when you
                  choose. Stop future access whenever you need.
                </p>
              </div>
            </div>
            <div className="info-box">
              <Lightbulb size={17} />
              <p>
                <strong>Try the full loop:</strong>{" "}
                {live
                  ? "add a memory, invite a trusted person, and choose the exact version you want to share."
                  : "edit a memory, manage Ahmed’s access in People, then switch to Ahmed’s sample view and ask about his son."}
              </p>
            </div>
            <p className="dialog-fineprint">
              {live
                ? "Your account, memories, connections, and permissions are saved in your local database. Emails are captured in Mailpit on this computer. OpenRouter answers use your message and approved context. Find memories creates private suggestions from your own words. Review and confirm each in Memory. Questions and context are sent to OpenRouter and its model provider under the active workspace data policy. External assistant integrations are not connected."
                : "This is an interactive design prototype. It uses sample people, browser-local data, and sample replies. Real authentication, database persistence, email, and AI services are not connected. It is not a place to enter private information."}
            </p>
            <button
              className="button primary full-width"
              onClick={() => setModal(null)}
            >
              Make yourself at home
              <ArrowRight size={15} />
            </button>
          </Dialog>
        )}
        {modal?.type === "reset" && (
          <Dialog
            title="Start the preview fresh?"
            eyebrow="SAMPLE DATA"
            onClose={() => setModal(null)}
          >
            <p className="dialog-lead">
              This resets only this design preview’s sample memories, sharing
              choices, and local conversations.
            </p>
            <div className="dialog-actions">
              <button className="button outline" onClick={() => setModal(null)}>
                Keep exploring
              </button>
              <button
                className="button primary"
                onClick={() => {
                  setState(createSeed());
                  setMessages({});
                  setUserId("mubashir");
                  setFilter("All memories");
                  setView("assistant");
                  setModal(null);
                  notify("The sample world is ready to explore again.");
                }}
              >
                <RefreshCw size={15} />
                Reset sample data
              </button>
            </div>
          </Dialog>
        )}
        {toast && (
          <div className="toast" role="status" aria-live="polite">
            <CheckCheck size={18} />
            <span>{toast}</span>
            <button
              aria-label="Dismiss notification"
              onClick={() => setToast("")}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </RequestContext.Provider>
  );
}

function RenameConversationDialog({ title, busy, onClose, onSave }: { title: string; busy: boolean; onClose: () => void; onSave: (title: string) => Promise<void> }) {
  const [value, setValue] = useState(title);
  return <Dialog title="Rename conversation" eyebrow="YOUR CHAT HISTORY" onClose={onClose}><form onSubmit={event => { event.preventDefault(); if (value.trim()) void onSave(value.trim()); }}><label className="form-label" htmlFor="conversation-title">Title</label><input id="conversation-title" className="form-input" maxLength={120} required autoFocus value={value} onChange={event => setValue(event.target.value)}/><div className="dialog-actions"><button type="button" className="button outline" disabled={busy} onClick={onClose}>Cancel</button><button className="button primary" disabled={busy || !value.trim()} type="submit">Save title</button></div></form></Dialog>;
}
function SourceMessageDialog({ conversationId, messageId, request, onClose, onOpen }: { conversationId: string; messageId: string; request: (path: string) => Promise<any>; onClose: () => void; onOpen: () => void }) {
  const api = useRef(request); api.current = request;
  const [source, setSource] = useState<{ text: string; title: string } | null>(null), [error, setError] = useState("");
  useEffect(() => { let active = true; void api.current("/api/conversations/" + conversationId + "/source?messageId=" + messageId).then(value => { if (active) setSource(value); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "This message is unavailable."); }); return () => { active = false; }; }, [conversationId, messageId]);
  return <Dialog title="Your original message" eyebrow="MEMORY SOURCE" onClose={onClose}>{error ? <p role="alert" className="form-error">{error}</p> : source ? <><p className="dialog-lead">{source.title}</p><blockquote className="saved-message-source">{source.text}</blockquote><button className="button primary" onClick={onOpen}>Open conversation<ArrowRight size={14}/></button></> : <p role="status">Loading saved message…</p>}</Dialog>;
}
function MemoryDialog({
  title,
  memory,
  onClose,
  onSave,
  onRemove,
  onViewSource,
  related,
  ownerId,
  onMerge,
}: {
  title: string;
  memory?: Memory;
  onClose: () => void;
  onSave: (text: string, category: Category) => void;
  onRemove?: () => void;
  onViewSource?: () => void;
  related?: Memory[];
  ownerId?: string;
  onMerge?: (target: Memory, text: string) => void;
}) {
  const { live } = useContext(RequestContext);
  const [text, setText] = useState(memory ? current(memory).text : "");
  const [category, setCategory] = useState<Category>(
    memory?.category ?? "Goals"
  );
  const [reviewTargets] = useState(related ?? []), [targetId, setTargetId] = useState("");
  const matches = memory?.status === "suggested" && onMerge ? relatedMemories(text, category, reviewTargets, ownerId ?? "") : [];
  const selectedTarget = reviewTargets.find(target => target.id === targetId);
  const visibleMatches = selectedTarget && !matches.some(match => match.memory.id === selectedTarget.id) ? [{ memory: selectedTarget, score: 0, kind: "related" as const }, ...matches] : matches;
  return (
    <Dialog
      title={title}
      eyebrow={memory ? "REVIEW YOUR MEMORY" : "ADD TO YOUR PRIVATE SPACE"}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) { if (selectedTarget && onMerge) onMerge(selectedTarget, text.trim()); else onSave(text.trim(), category); }
        }}
      >
        {memory?.evidence && (
          <div className="memory-evidence">
            <span className="eyebrow">FROM YOUR MESSAGE</span>
            <blockquote>{memory.evidence}</blockquote>
            <p>
              AI can make mistakes. Check the wording and category before
              confirming.
            </p>
          </div>
        )}
        {onViewSource && <button type="button" className="text-button memory-source-link" onClick={onViewSource}><MessageSquare size={13}/>View original saved message</button>}
        {visibleMatches.length > 0 && <section className="memory-review-matches" aria-label="Related saved memories"><h3>Compare with your saved memory</h3><p>These are possible matches. Review both statements before choosing.</p><label className="memory-match-option"><input type="radio" name="memory-resolution" checked={!targetId} onChange={() => setTargetId("")}/><span><strong>Keep as a new memory</strong><small>Leave existing memories unchanged.</small></span></label>{visibleMatches.map(match => <label className="memory-match-option" key={match.memory.id}><input type="radio" name="memory-resolution" checked={targetId === match.memory.id} onChange={() => setTargetId(match.memory.id)}/><span><strong>{match.kind === "duplicate" ? "Duplicate wording" : match.kind === "details" ? "Different details — review both" : "Related memory"} · version {current(match.memory).number}</strong><span>{current(match.memory).text}</span><small>Update this {match.memory.category.toLowerCase()} memory with your reviewed text below. Existing shared copies keep their approved version.</small></span></label>)}</section>}
        <label className="form-label" htmlFor="memory-text">
          What would you like to remember?
        </label>
        <textarea
          id="memory-text"
          className="form-textarea"
          autoFocus
          rows={5}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="A goal, a preference, a plan. Write it in your own words."
          required
        />
        <label className="form-label" htmlFor="memory-category">
          Keep it under
        </label>
        <select
          id="memory-category"
          className="form-select"
          value={selectedTarget?.category ?? category}
          disabled={!!selectedTarget || (!!memory && (memory.status !== "suggested" || !live))}
          onChange={(e) => setCategory(e.target.value as Category)}
        >
          {CATEGORIES.map((cat) => (
            <option key={cat}>{cat}</option>
          ))}
        </select>
        <div className="info-box">
          <LockKeyhole size={17} />
          <p>
            {memory
              ? "Edits stay private. People continue to see the version you previously approved until you publish an update."
              : "This memory belongs in your private space. Adding it doesn’t share it with anyone."}
          </p>
        </div>
        <div className="dialog-actions">
          {onRemove && (
            <button
              type="button"
              className="text-button danger"
              onClick={onRemove}
            >
              <Trash2 size={14} />
              Remove memory
            </button>
          )}
          <div className="actions-spacer" />
          <button type="button" className="button outline" onClick={onClose}>
            Cancel
          </button>
          <button
            className="button primary"
            type="submit"
            disabled={!text.trim()}
          >
            <Check size={15} />
            {selectedTarget ? "Update existing memory" : memory?.status === "suggested"
              ? visibleMatches.length ? "Keep as new memory" : "Confirm memory"
              : "Save privately"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
function SharingDialog({
  state,
  owner,
  person,
  onClose,
  onPublish,
  onRevoke,
}: {
  state: State;
  owner: UserId;
  person: Person;
  onClose: () => void;
  onPublish: (
    ids: string[],
    days: number | null,
    selections?: { memoryId: string; version: number }[]
  ) => void;
  onRevoke: () => void;
}) {
  const [snapshot] = useState(state);
  const active = visibleGrants(snapshot, owner, person.id);
  const [selected, setSelected] = useState<string[]>(
    active.map((g) => g.memoryId)
  );
  const [days, setDays] = useState("30");
  const [withdrawing, setWithdrawing] = useState(false);
  const options = snapshot.memories.filter(
    (m) => m.ownerId === owner && m.status === "confirmed"
  );
  return (
    <Dialog
      title={"What can " + person.shortName + " know?"}
      eyebrow="YOUR SHARING CHOICES"
      onClose={onClose}
      wide
    >
      <div className="sharing-recipient">
        <Avatar person={person} />
        <div>
          <strong>{person.name}</strong>
          <small>{relation(owner, person.id)} · Connected account</small>
        </div>
        <Pill tone="green">
          <ShieldCheck size={11} />
          Named access
        </Pill>
      </div>
      <p className="dialog-lead">
        Choose the exact context {person.shortName}’s assistant can use. New
        memories and future edits stay private until you approve them.
      </p>
      <div className="sharing-options">
        {options.map((memory) => {
          const grant = active.find((g) => g.memoryId === memory.id);
          const changed = grant && grant.version !== current(memory).number;
          return (
            <label
              key={memory.id}
              className={`sharing-option ${
                selected.includes(memory.id) ? "checked" : ""
              }`}
            >
              <input
                type="checkbox"
                checked={selected.includes(memory.id)}
                onChange={(e) =>
                  setSelected((ids) =>
                    e.target.checked
                      ? [...ids, memory.id]
                      : ids.filter((id) => id !== memory.id)
                  )
                }
              />
              <span>
                <span className="sharing-option-category">
                  {memory.category}
                  <small>v{current(memory).number}</small>
                  {changed && <b>Updated · review this version</b>}
                </span>
                <span className="sharing-option-text">
                  {current(memory).text}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <div className="expiry-field">
        <label htmlFor="sharing-expiry">
          <Clock3 size={15} />
          Allow future access for
        </label>
        <select
          id="sharing-expiry"
          className="form-select"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </select>
      </div>
      <div className="info-box">
        <ShieldCheck size={17} />
        <p>
          <strong>
            {selected.length} exact{" "}
            {selected.length === 1 ? "memory" : "memories"} selected.
          </strong>{" "}
          Original conversations and source documents stay private.
        </p>
      </div>
      {withdrawing && (
        <div className="withdraw-notice">
          <strong>Stop all future access for {person.shortName}?</strong>
          <p>
            New questions won’t retrieve your context. Information already shown
            to a person or their assistant cannot be recalled.
          </p>
          <div>
            <button
              className="button small outline"
              onClick={() => setWithdrawing(false)}
            >
              Keep access
            </button>
            <button className="button small danger-solid" onClick={onRevoke}>
              Stop future access
            </button>
          </div>
        </div>
      )}
      <div className="dialog-actions">
        {active.length > 0 && !withdrawing && (
          <button
            className="text-button danger"
            onClick={() => setWithdrawing(true)}
          >
            Stop sharing
          </button>
        )}
        <div className="actions-spacer" />
        <button className="button outline" onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          onClick={() =>
            onPublish(
              selected,
              Number(days),
              options
                .filter((m) => selected.includes(m.id))
                .map((m) => ({ memoryId: m.id, version: current(m).number }))
            )
          }
        >
          <Check size={15} />
          Publish sharing update
        </button>
      </div>
    </Dialog>
  );
}
function InviteDialog({
  onClose,
  onInvite,
}: {
  onClose: () => void;
  onInvite: (email: string, relationship: string) => void;
}) {
  const [email, setEmail] = useState(""),
    [relationship, setRelationship] = useState("Friend");
  const { live } = useContext(RequestContext);
  return (
    <Dialog
      title="Make a meaningful connection."
      eyebrow="INVITE SOMEONE"
      onClose={onClose}
    >
      <p className="dialog-lead">
        A connection creates the possibility of shared context. Both of you
        still choose what to share.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onInvite(email, relationship);
        }}
      >
        <label className="form-label" htmlFor="invite-email">
          Their email address
        </label>
        <input
          id="invite-email"
          className="form-input"
          type="email"
          autoFocus
          required
          placeholder="someone@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label className="form-label" htmlFor="invite-relationship">
          They’re your…
        </label>
        <select
          id="invite-relationship"
          className="form-select"
          value={relationship}
          onChange={(e) => setRelationship(e.target.value)}
        >
          {[
            "Friend",
            "Father",
            "Mother",
            "Son",
            "Daughter",
            "Mentor",
            "Colleague",
            "Other",
          ].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <div className="info-box">
          <Mail size={17} />
          <p>
            {live
              ? "The invitation goes to your local email inbox. It must be accepted using this verified email address and expires in 7 days."
              : "This creates a sample invitation in this preview. No email will be sent."}
          </p>
        </div>
        <div className="dialog-actions">
          <button type="button" className="button outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            <Plus size={15} />
            Create invitation
          </button>
        </div>
      </form>
    </Dialog>
  );
}
