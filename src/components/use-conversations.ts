"use client";
import { useEffect, useRef, useState } from "react";
import type { ConversationList, ConversationPage, ConversationSummary, ConversationTurn, SendTurn } from "@/lib/conversation-types";
type LocalTurn = ConversationTurn & { localOnly?: boolean; retryBody?: SendTurn };
type Page = Omit<ConversationPage, "turns"> & { turns: LocalTurn[] };
type Request = (path: string, payload?: unknown, method?: string) => Promise<any>;
const message = (error: unknown) => error instanceof Error ? error.message : "The conversation could not be updated.";
export function useConversations(enabled: boolean, userId: string, request: Request, onError: (text: string) => void, onOpen?: (page: ConversationPage) => void) {
  const api = useRef(request), report = useRef(onError), opened = useRef(onOpen);
  api.current = request; report.current = onError; opened.current = onOpen;
  const [list, setList] = useState<ConversationSummary[]>([]), [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null), [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(enabled), [sending, setSending] = useState(false), [changing, setChanging] = useState(false);
  const [search, setSearchValue] = useState(""), [searching, setSearching] = useState(false), searchRef = useRef(""), searchTouched = useRef(false);
  function setSearch(value: string) { searchTouched.current = true; ++listGeneration.current; searchRef.current = value.trim(); setSearchValue(value); }
  const selected = useRef<string | null>(null), currentPage = useRef<Page | null>(null), generation = useRef(0), listGeneration = useRef(0), lock = useRef(false);
  const draftId = useRef<string | null>(null);
  function url(id: string | null) { const value = new URL(window.location.href); if (id) value.searchParams.set("chat", id); else value.searchParams.delete("chat"); window.history.replaceState(null, "", value); }
  function accept(data: Page, stamp: number) {
    if (generation.current !== stamp || selected.current !== data.conversation.id) return;
    const local = currentPage.current?.conversation.id === data.conversation.id ? currentPage.current.turns.filter(turn => turn.localOnly && !data.turns.some(saved => saved.id === turn.id)) : [];
    const next = { ...data, turns: [...data.turns, ...local] };
    currentPage.current = next; setPage(next);
    if (!searchRef.current) setList(old => [data.conversation, ...old.filter(item => item.id !== data.conversation.id)]);
  }
  async function loadList(append = false, cursor?: string) {
    const stamp = append ? listGeneration.current : ++listGeneration.current;
    const params = new URLSearchParams(); if (cursor) params.set("cursor", cursor); if (searchRef.current) params.set("q", searchRef.current);
    const result: ConversationList = await api.current("/api/conversations" + (params.size ? "?" + params.toString() : ""));
    if (listGeneration.current !== stamp) return result;
    setList(old => append ? [...old, ...result.conversations.filter(item => !old.some(existing => existing.id === item.id))] : result.conversations);
    setNextCursor(result.nextCursor); return result;
  }
  async function load(id: string, stamp = generation.current) {
    const result: Page = await api.current("/api/conversations/" + id); accept(result, stamp); return result;
  }
  async function open(id: string) {
    const stamp = ++generation.current; selected.current = id; setSelectedId(id); currentPage.current = null; setPage(null); setLoading(true); url(id);
    try { const data = await load(id, stamp); if (stamp === generation.current) opened.current?.(data); }
    catch (error) { if (stamp === generation.current) report.current(message(error)); }
    finally { if (stamp === generation.current) setLoading(false); }
  }
  async function create() {
    setSearch("");
    const id = draftId.current ?? crypto.randomUUID(); draftId.current = id;
    const result = await api.current("/api/conversations", { conversationId: id });
    draftId.current = null;
    const data: Page = { conversation: result.conversation, turns: [], beforeSequence: null };
    ++generation.current; selected.current = id; setSelectedId(id); currentPage.current = data; setPage(data); url(id);
    setList(old => [data.conversation, ...old.filter(item => item.id !== id)]); return id;
  }
  async function startNew() {
    if (lock.current) return;
    lock.current = true; setChanging(true);
    try { await create(); return true; } catch (error) { report.current(message(error)); return false; }
    finally { lock.current = false; setChanging(false); }
  }
  async function refresh() {
    const id = selected.current, stamp = generation.current;
    try { await Promise.all([loadList(), ...(id ? [load(id, stamp)] : [])]); }
    catch (error) { report.current(message(error)); }
  }
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const initialize = async () => {
      try {
        const result = await loadList(); if (cancelled) return;
        const query = new URLSearchParams(window.location.search).get("chat");
        const id = query && /^[a-f0-9-]{36}$/i.test(query) ? query : result.conversations[0]?.id;
        if (id) await open(id);
      } catch (error) { if (!cancelled) report.current(message(error)); }
      finally { if (!cancelled) setLoading(false); }
    };
    void initialize();
    const focus = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", focus);
    return () => { cancelled = true; ++generation.current; ++listGeneration.current; window.removeEventListener("focus", focus); };
  }, [enabled, userId]);
  useEffect(() => {
    if (!enabled || !searchTouched.current) return;
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => { void loadList().catch(error => { if (!cancelled) report.current(message(error)); }).finally(() => { if (!cancelled) setSearching(false); }); }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, search]);
  const processing = list.some(item => item.processing) || !!page?.turns.some(turn => turn.state === "processing");
  useEffect(() => {
    if (!enabled || !processing) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 4000);
    return () => clearInterval(timer);
  }, [enabled, processing, selectedId]);
  async function dispatch(id: string, body: SendTurn, retry = false) {
    const stamp = generation.current;
    try {
      const path = "/api/conversations/" + id + "/turns" + (retry ? "/" + body.turnId + "/retry" : "");
      const data: Page = await api.current(path, retry ? { attemptId: body.attemptId } : body);
      accept(data, stamp); await loadList();
    } catch (error) {
      // Reconcile uncertain HTTP outcomes against the saved turn. A retry of an
      // unsent/unknown turn always reuses its original identifiers.
      try { await load(id, stamp); } catch { /* Keep the local draft recoverable. */ }
      if (selected.current === id && generation.current === stamp) {
        const present = currentPage.current?.turns.find(turn => turn.id === body.turnId && !turn.localOnly);
        if (!present || present.state === "failed") report.current(message(error));
        if (!present) setPage(old => {
          if (!old || old.conversation.id !== id) return old;
          const turns = old.turns.map(turn => turn.id === body.turnId ? { ...turn, state: "failed" as const, error: "Delivery is unconfirmed. Retry to check or send this same message.", localOnly: true, retryBody: body } : turn);
          const next = { ...old, turns }; currentPage.current = next; return next;
        });
      }
    }
  }
  async function send(question: string, scope: string, rerank = true) {
    if (lock.current || processing || loading) return;
    lock.current = true; setSending(true);
    try {
      const id = selected.current ?? await create();
      const snapshot = currentPage.current;
      if (!snapshot || snapshot.conversation.id !== id) throw new Error("Open the conversation before sending.");
      const body: SendTurn = { turnId: crypto.randomUUID(), attemptId: crypto.randomUUID(), question, scope, afterTurnId: snapshot.conversation.lastTurnId, rerank };
      const optimistic: LocalTurn = { id: body.turnId, assistantId: body.turnId + "-pending", sequence: snapshot.conversation.turnCount + 1, question, scope, state: "processing", attemptId: body.attemptId, createdAt: new Date().toISOString(), reply: null, error: null, extractionComplete: false, historyAllowed: true, localOnly: true, retryBody: body };
      const next = { ...snapshot, turns: [...snapshot.turns, optimistic] }; currentPage.current = next; setPage(next);
      await dispatch(id, body);
    } catch (error) { report.current(message(error)); }
    finally { lock.current = false; setSending(false); }
  }
  async function retry(turnId: string) {
    const snapshot = currentPage.current, turn = snapshot?.turns.find(item => item.id === turnId);
    if (!snapshot || !turn || lock.current || processing || turn.state !== "failed") return;
    lock.current = true; setSending(true); report.current("");
    try {
      const body = turn.localOnly && turn.retryBody ? { ...turn.retryBody, afterTurnId: snapshot.conversation.lastTurnId } : { turnId: turn.id, attemptId: crypto.randomUUID(), question: turn.question, scope: turn.scope, afterTurnId: null };
      await dispatch(snapshot.conversation.id, body, !turn.localOnly);
    } finally { lock.current = false; setSending(false); }
  }
  async function rename(id: string, title: string) {
    setChanging(true);
    try { await api.current("/api/conversations/" + id, { title }, "PATCH"); await refresh(); return true; }
    catch (error) { report.current(message(error)); return false; }
    finally { setChanging(false); }
  }
  async function remove(id: string) {
    setChanging(true);
    try {
      await api.current("/api/conversations/" + id, undefined, "DELETE");
      if (selected.current === id) { ++generation.current; selected.current = null; setSelectedId(null); currentPage.current = null; setPage(null); url(null); }
      await loadList(); return true;
    } catch (error) { report.current(message(error)); return false; }
    finally { setChanging(false); }
  }
  async function older() {
    const snapshot = currentPage.current, stamp = generation.current;
    if (!snapshot?.beforeSequence) return;
    setChanging(true);
    try {
      const data: ConversationPage = await api.current("/api/conversations/" + snapshot.conversation.id + "?beforeSequence=" + snapshot.beforeSequence);
      if (stamp === generation.current) {
        const next = { ...snapshot, turns: [...data.turns, ...snapshot.turns.filter(turn => !data.turns.some(item => item.id === turn.id))], beforeSequence: data.beforeSequence };
        currentPage.current = next; setPage(next);
      }
    } catch (error) { report.current(message(error)); }
    finally { setChanging(false); }
  }
  function clear() { ++generation.current; ++listGeneration.current; selected.current = null; currentPage.current = null; setSelectedId(null); setPage(null); setList([]); }
  return { list, selectedId, page, loading, busy: sending || processing, changing, nextCursor, search, setSearch, searching, open, startNew, send, retry, rename, remove, older, refresh, clear,
    more: async () => { if (nextCursor) { setChanging(true); try { await loadList(true, nextCursor); } catch (error) { report.current(message(error)); } finally { setChanging(false); } } } };
}
