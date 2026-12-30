"use client";
import { useCallback, useRef, useState } from "react";
import type { Attempt, Candidate, RunEvent } from "@/lib/types";

export type Run = {
  state: "idle" | "running" | "done" | "error";
  search: Extract<RunEvent, { type: "search" }> | null;
  attempts: Attempt[];
  result: Extract<RunEvent, { type: "done" }> | null;
  error: string | null;
};

const IDLE: Run = { state: "idle", search: null, attempts: [], result: null, error: null };

function apply(run: Run, event: RunEvent): Run {
  switch (event.type) {
    case "search":
      return { ...run, search: event };
    case "attempt":
      return { ...run, attempts: [...run.attempts, event.attempt] };
    case "done":
      return { ...run, state: "done", result: event };
    case "error":
      return { ...run, state: "error", error: event.message };
  }
}

/** Runs a job on the server and updates as each event arrives. Starting again cancels the last run. */
export function useRun(url: string) {
  const [run, setRun] = useState<Run>(IDLE);
  const current = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    current.current?.abort();
    setRun(IDLE);
  }, []);

  /** Shows a run that was recorded earlier. Nothing is called. */
  const play = useCallback((events: RunEvent[]) => {
    current.current?.abort();
    setRun(events.reduce(apply, IDLE));
  }, []);

  const start = useCallback(
    async (body: Record<string, unknown>) => {
      current.current?.abort();
      const control = new AbortController();
      current.current = control;
      setRun({ ...IDLE, state: "running" });
      const fail = (error: string) => setRun((r) => ({ ...r, state: "error", error }));
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: control.signal,
        });
        if (!response.ok || !response.body) {
          const problem = await response.json().catch(() => null);
          if (!control.signal.aborted) fail(problem?.error ?? "The server did not answer. Try again.");
          return;
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        let ended = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const text of lines) {
            if (!text) continue;
            const event = JSON.parse(text) as RunEvent;
            ended ||= event.type === "done" || event.type === "error";
            if (!control.signal.aborted) setRun((r) => apply(r, event));
          }
        }
        if (!ended && !control.signal.aborted) fail("The run stopped early. Try again.");
      } catch {
        if (!control.signal.aborted) fail("Lost the connection. Try again.");
      }
    },
    [url],
  );

  return { run, start, play, reset };
}

export const tryingOut = (candidates: Candidate[]) => candidates.filter((c) => c.outcome === "tries_out");
