"use client";
import { useEffect, useRef, useState } from "react";
import type { IndexProgress } from "@/lib/indexing-types";
type Request = (path: string, payload?: unknown) => Promise<any>;
export function useMemoryPreparation(enabled: boolean, userId: string, sourceRevision: string, paused: boolean, request: Request) {
  const api = useRef(request), pausedRef = useRef(paused), active = useRef<Promise<unknown> | null>(null), disposed = useRef(false);
  api.current = request; pausedRef.current = paused;
  const [progress, setProgress] = useState<IndexProgress | null>(null), [running, setRunning] = useState(false);
  async function refresh() {
    if (!enabled) return;
    try { const result: IndexProgress = await api.current("/api/assistant/index-memories"); if (!disposed.current) setProgress(result); }
    catch { /* Session failures use the normal request helper; preparation is optional. */ }
  }
  useEffect(() => { disposed.current = false; if (enabled) void refresh(); return () => { disposed.current = true; }; }, [enabled, userId, sourceRevision]);
  useEffect(() => {
    if (!enabled || !progress?.enabled || !progress.pending || running || paused) return;
    const wait = progress.retryAfter ? Math.max(1500, Date.parse(progress.retryAfter) - Date.now()) : 1800;
    const timer = setTimeout(() => {
      if (pausedRef.current || document.visibilityState !== "visible" || active.current) return;
      setRunning(true);
      const promise = api.current("/api/assistant/index-memories", { requestId: crypto.randomUUID() }).then((result: IndexProgress) => { if (!disposed.current) setProgress(result); }).catch(() => {
        if (!disposed.current) setProgress(old => old ? { ...old, state: "backoff", retryAfter: new Date(Date.now() + 30000).toISOString(), notice: "Search preparation is paused. Keyword matching is available." } : old);
      }).finally(() => { active.current = null; if (!disposed.current) setRunning(false); });
      active.current = promise;
    }, Math.min(wait, 900000));
    return () => clearTimeout(timer);
  }, [enabled, progress, paused, running]);
  useEffect(() => {
    if (!enabled) return;
    const focus = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, [enabled]);
  return { progress, running, refresh, wait: async () => { await active.current; } };
}
