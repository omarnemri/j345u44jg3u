import React, { useEffect, useRef, useState } from "react";
import { useCurrentUser } from "@/hooks/use-current-user";

interface AiMessage {
  id: number;
  role: "user" | "agent" | "command" | "output-ack" | "done" | "error";
  content: string;
}

type InjectFn = (cmd: string) => Promise<string>;

let msgIdCounter = 0;
function nextId() {
  return ++msgIdCounter;
}

/**
 * AI_OPERATIVE_AGENT panel — a monochromatic chat interface that accepts
 * natural-language cybersecurity tasks, generates shell commands via GPT,
 * and autonomously injects them into the live terminal one-by-one,
 * waiting for each output before deciding the next move.
 */
export default function AiPanel({
  injectCommandRef,
}: {
  injectCommandRef: React.MutableRefObject<InjectFn | null>;
}) {
  const { user } = useCurrentUser();
  const [messages, setMessages] = useState<AiMessage[]>([
    {
      id: nextId(),
      role: "agent",
      content:
        "AI_OPERATIVE_AGENT online. Describe a cybersecurity task and I will autonomously execute it in the terminal.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [statusLine, setStatusLine] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef(false);

  const MAX_ITERATIONS = 12;

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, statusLine]);

  const push = (role: AiMessage["role"], content: string) => {
    setMessages((prev) => [...prev, { id: nextId(), role, content }]);
  };

  const runTask = async () => {
    const task = input.trim();
    if (!task || isRunning) return;
    setInput("");
    setIsRunning(true);
    abortRef.current = false;
    push("user", task);
    setStatusLine("AI_AGENT initializing...");

    try {
      // ── Step 1: Start session ──────────────────────────────────────────
      const startRes = await fetch("/api/ai/task", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          task,
          installedTools: user?.installedTools ?? [],
        }),
      });

      if (!startRes.ok) {
        const err = await startRes.json().catch(() => ({ error: startRes.statusText }));
        push("error", `API error: ${String(err.error ?? "unknown")}`);
        return;
      }

      let data: { sessionId?: string; done: boolean; command?: string; summary?: string } =
        await startRes.json();

      if (data.done) {
        push("done", data.summary ?? "Task complete.");
        setStatusLine("");
        return;
      }

      let sessionId = data.sessionId!;

      // ── Command execution loop ─────────────────────────────────────────
      for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
        if (abortRef.current) {
          push("error", "Task aborted by operative.");
          break;
        }

        const command = (data.command ?? "").trim();
        if (!command) {
          push("error", "AI returned an empty command.");
          break;
        }

        push("command", command);
        setStatusLine(`Injecting command ${iteration + 1} of ${MAX_ITERATIONS}...`);

        // Inject command into the terminal and wait for output
        const inject = injectCommandRef.current;
        if (!inject) {
          push("error", "Terminal not ready — open the CO-OP terminal first.");
          break;
        }

        let output = "";
        try {
          output = await inject(command);
        } catch (injectErr) {
          push("error", `Terminal injection failed: ${String(injectErr)}`);
          break;
        }

        setStatusLine("Analysing output...");

        // ── Step N: Get next command ───────────────────────────────────
        const nextRes = await fetch("/api/ai/next", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ sessionId, output }),
        });

        if (!nextRes.ok) {
          const err = await nextRes.json().catch(() => ({ error: nextRes.statusText }));
          push("error", `API error: ${String(err.error ?? "unknown")}`);
          break;
        }

        const nextData: { done: boolean; command?: string; summary?: string } =
          await nextRes.json();

        if (nextData.done) {
          push("done", nextData.summary ?? "Task complete.");
          setStatusLine("");
          return;
        }

        // Prepare for next iteration
        data = { ...nextData, sessionId };
      }

      // Exceeded max iterations without DONE
      if (!abortRef.current) {
        push("agent", `Max iterations (${MAX_ITERATIONS}) reached. Check terminal for results.`);
      }
    } catch (err) {
      push("error", `Unexpected error: ${String(err)}`);
    } finally {
      setIsRunning(false);
      setStatusLine("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void runTask();
    }
  };

  return (
    <div className="flex flex-col h-full bg-background border-l border-border font-mono text-xs">
      {/* Header */}
      <div className="shrink-0 px-4 py-2 border-b border-border bg-secondary flex items-center justify-between">
        <span className="font-bold uppercase tracking-widest text-xs">[AI_OPERATIVE_AGENT]</span>
        {isRunning && (
          <button
            onClick={() => {
              abortRef.current = true;
            }}
            className="text-[10px] uppercase tracking-widest text-muted-foreground hover:text-destructive transition-colors"
          >
            [ABORT]
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((m) => (
          <AiMessage key={m.id} message={m} />
        ))}

        {/* Live status line */}
        {statusLine && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="animate-pulse">▍</span>
            <span className="uppercase tracking-wider">{statusLine}</span>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-border p-2 flex flex-col gap-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isRunning}
          rows={2}
          placeholder={
            isRunning
              ? "AI is operating the terminal..."
              : "Describe a task... (Enter to run)"
          }
          className="w-full bg-transparent resize-none outline-none text-foreground placeholder:text-muted-foreground/50 font-mono text-xs leading-relaxed disabled:opacity-50"
        />
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-muted-foreground uppercase tracking-widest">
            {isRunning ? "RUNNING" : "READY"}
          </span>
          <button
            onClick={() => void runTask()}
            disabled={isRunning || !input.trim()}
            className="px-3 py-1 border border-border text-xs uppercase tracking-widest font-bold hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-30"
          >
            {isRunning ? "..." : "[RUN]"}
          </button>
        </div>
      </div>
    </div>
  );
}

function AiMessage({ message }: { message: AiMessage }) {
  const { role, content } = message;

  if (role === "user") {
    return (
      <div className="border border-border bg-secondary/20 p-2">
        <div className="text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
          OPERATIVE
        </div>
        <div className="text-foreground break-words whitespace-pre-wrap">{content}</div>
      </div>
    );
  }

  if (role === "command") {
    return (
      <div className="border border-primary/40 bg-primary/5 p-2">
        <div className="text-[10px] text-primary uppercase tracking-widest mb-1">
          AI → CMD
        </div>
        <div className="text-primary font-bold break-all">$ {content}</div>
      </div>
    );
  }

  if (role === "done") {
    return (
      <div className="border border-border bg-secondary/10 p-2">
        <div className="text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
          TASK COMPLETE
        </div>
        <div className="text-foreground break-words whitespace-pre-wrap">{content}</div>
      </div>
    );
  }

  if (role === "error") {
    return (
      <div className="text-destructive-foreground border border-destructive/40 bg-destructive/5 p-2">
        <div className="text-[10px] uppercase tracking-widest mb-1 opacity-70">ERROR</div>
        <div className="break-words">{content}</div>
      </div>
    );
  }

  // agent | output-ack
  return (
    <div className="text-muted-foreground break-words whitespace-pre-wrap">
      <span className="text-primary mr-1">▸</span>
      {content}
    </div>
  );
}
