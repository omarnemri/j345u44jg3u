import { useEffect, useRef, useState } from "react";
import { Terminal as XTerminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { isRadarCommand, handleRadarCommand } from "@/lib/radar-commands";
import { syntaxHighlight } from "@/lib/terminal-highlight";

interface TerminalOutputEvent {
  username: string;
  command: string;
  output: string;
  streaming?: boolean;
  createdAt: string;
}

interface TerminalStreamStartEvent {
  username: string;
  command: string;
  roomId?: number;
}

interface TerminalStreamChunkEvent {
  chunk: string;
  roomId?: number;
}

interface TerminalTypingEvent {
  username: string;
  buffer: string;
  roomId?: number;
}

/** Typing-indicator colors — only used for the multi-typer collision bar. */
const TYPING_COLORS = [
  "#E11D48", "#EA580C", "#CA8A04", "#16A34A",
  "#0891B2", "#7C3AED", "#DB2777",
];
function colorForUser(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return TYPING_COLORS[hash % TYPING_COLORS.length]!;
}

const LIGHT_ACCENT = "#1B5E20";
const DARK_ACCENT  = "#39FF14";

function terminalTheme(isDark: boolean) {
  const accent = isDark ? DARK_ACCENT : LIGHT_ACCENT;
  return {
    background: isDark ? "#000000" : "#ffffff",
    foreground: isDark ? "#ffffff" : "#000000",
    cursor:     isDark ? "#ffffff" : "#000000",
    cyan: accent, brightCyan: accent,
    green: isDark ? "#39FF14" : "#1B5E20",
    brightGreen: isDark ? "#39FF14" : "#1B5E20",
    selectionBackground: isDark
      ? "rgba(57,255,20,0.25)"
      : "rgba(27,94,32,0.15)",
  };
}

function normalizeNewlines(raw: string): string {
  return raw.replace(/\r?\n/g, "\r\n");
}

function eraseChars(term: XTerminal, count: number): void {
  for (let i = 0; i < count; i++) term.write("\b \b");
}

/** Function signature exposed via injectCommandRef. */
export type InjectFn = (cmd: string) => Promise<string>;

/**
 * Shared co-op terminal surface.
 *
 * Typing sync modes
 * ─────────────────
 * • ONE remote typer (local empty): ghost injected character-by-character.
 * • TWO OR MORE simultaneous: ghost suppressed, compact "[X] & [Y] typing…" bar.
 *
 * AI injection
 * ────────────
 * When `injectCommandRef` is provided, the parent (or AI panel) can call
 * `injectCommandRef.current(command)` to:
 *   1. Show an `ai_agent@reps:~$` prompt.
 *   2. Type the command character-by-character with a humanised delay.
 *   3. Submit it via the existing socket pipeline.
 *   4. Return a Promise that resolves with the accumulated command output.
 */
export default function TerminalView({
  username,
  roomId,
  injectCommandRef,
}: {
  username: string;
  roomId: number | null;
  injectCommandRef?: React.MutableRefObject<InjectFn | null>;
}) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const socketRef   = useRef<Socket | null>(null);

  // ── Refs (xterm-facing, no re-render) ────────────────────────────────────
  const inputBufferRef = useRef("");
  const ghostBufferRef = useRef("");
  const isExecutingRef = useRef(false);
  const liveTypersRef  = useRef<Record<string, string>>({});
  // AI output accumulation
  const pendingAiResolveRef = useRef<((out: string) => void) | null>(null);
  const aiOutputAccumRef    = useRef("");

  // ── React state (UI re-renders) ───────────────────────────────────────────
  const [liveTypers,    setLiveTypers]    = useState<Record<string, string>>({});
  const [localIsTyping, setLocalIsTyping] = useState(false);

  useEffect(() => {
    if (!terminalRef.current) return;

    const isDark   = document.documentElement.classList.contains("dark");
    const isMobile = window.innerWidth < 768;

    const term = new XTerminal({
      theme:      terminalTheme(isDark),
      fontFamily: '"Spline Sans Mono", monospace',
      fontSize:   isMobile ? 12 : 14,
      cursorBlink: true,
      scrollback:  10000,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    fitAddon.fit();

    const onResize = () => fitAddon.fit();
    window.addEventListener("resize", onResize);

    const onTheme = () => {
      term.options.theme = terminalTheme(
        document.documentElement.classList.contains("dark"),
      );
    };
    window.addEventListener("theme-change", onTheme);

    const socket = io({ path: "/api/socket.io/", withCredentials: true });
    socketRef.current = socket;

    // Event names
    const commandEvent      = roomId === null ? "terminal:command"      : "room:terminal:command";
    const outputEvent       = roomId === null ? "terminal:output"       : "room:terminal:output";
    const participantsEvent = roomId === null ? "terminal:participants"  : "room:participants";
    const typingEvent       = roomId === null ? "terminal:typing"       : "room:terminal:typing";
    const streamStartEvent  = roomId === null ? "terminal:stream:start" : "room:terminal:stream:start";
    const streamChunkEvent  = roomId === null ? "terminal:stream"       : "room:terminal:stream";

    // ── Helpers ───────────────────────────────────────────────────────────
    const updateGhost = (newGhost: string) => {
      const old = ghostBufferRef.current;
      if (old === newGhost) return;
      eraseChars(term, old.length);
      if (newGhost.length > 0) term.write(`\x1b[2;3m${newGhost}\x1b[0m`);
      ghostBufferRef.current = newGhost;
    };
    const clearGhost = () => updateGhost("");

    /** Normal operative prompt (green). */
    const prompt = () =>
      term.write(`\r\n\x1b[32m${username}@reps\x1b[0m:~$ `);

    /** AI prompt (magenta) — replaces whatever is on the current line. */
    const aiPrompt = () => {
      term.write("\r\x1b[K");
      term.write(`\x1b[35mai_agent\x1b[0m@reps:~$ `);
    };

    const reconcileTypingDisplay = () => {
      const remoteActive = Object.entries(liveTypersRef.current).filter(
        ([, buf]) => buf.length > 0,
      );
      if (
        !isExecutingRef.current &&
        inputBufferRef.current.length === 0 &&
        remoteActive.length === 1
      ) {
        updateGhost(remoteActive[0]![1]);
      } else {
        clearGhost();
      }
    };

    const emitTyping = () => {
      const payload =
        roomId === null
          ? { buffer: inputBufferRef.current }
          : { roomId, buffer: inputBufferRef.current };
      socket.emit(typingEvent, payload);
    };

    // ── AI command injection (exposed via ref) ────────────────────────────
    if (injectCommandRef) {
      injectCommandRef.current = (command: string): Promise<string> =>
        new Promise((resolve) => {
          // Clear any ghost or in-progress local input first
          clearGhost();
          eraseChars(term, inputBufferRef.current.length);
          inputBufferRef.current = "";

          // Show the AI operative prompt
          aiPrompt();

          // Type chars with a humanised 40-90ms per-character delay
          const chars = command.split("");
          let i = 0;

          const typeNext = () => {
            if (i < chars.length) {
              const ch = chars[i]!;
              const oldLen = inputBufferRef.current.length;
              inputBufferRef.current += ch;
              eraseChars(term, oldLen);
              term.write(syntaxHighlight(inputBufferRef.current));
              i++;
              setTimeout(typeNext, 40 + Math.random() * 50);
            } else {
              // Submit — register the AI resolve before emitting so the
              // output handler can resolve it when the response arrives.
              pendingAiResolveRef.current = resolve;
              aiOutputAccumRef.current    = "";

              const cmd = inputBufferRef.current.trim();
              inputBufferRef.current  = "";
              isExecutingRef.current  = true;
              term.write("\r\n");
              const payload =
                roomId === null ? { command: cmd } : { roomId, command: cmd };
              socket.emit(commandEvent, payload);
            }
          };
          typeNext();
        });
    }

    // ── Socket events ─────────────────────────────────────────────────────
    socket.on("connect", () => {
      if (roomId === null) socket.emit("terminal:join");
      else                 socket.emit("room:join", { roomId });
    });

    socket.on(participantsEvent, () => {
      // participants list is no longer displayed (AI panel replaced the sidebar)
    });

    socket.on("room:error", ({ message }: { message: string }) => {
      term.writeln(`\r\n\x1b[1m[ERROR] ${message}\x1b[0m`);
    });

    // Typing sync
    socket.on(typingEvent, (payload: TerminalTypingEvent) => {
      if (roomId !== null && payload.roomId !== roomId) return;
      if (payload.username === username) return;

      if (payload.buffer) {
        liveTypersRef.current[payload.username] = payload.buffer;
      } else {
        delete liveTypersRef.current[payload.username];
      }
      setLiveTypers({ ...liveTypersRef.current });
      reconcileTypingDisplay();
    });

    // Streaming: header line
    socket.on(streamStartEvent, (payload: TerminalStreamStartEvent) => {
      if (roomId !== null && payload.roomId !== roomId) return;
      clearGhost();
      term.write("\r\x1b[K");
      term.writeln(
        `\x1b[90m[${payload.username}]\x1b[0m ${payload.command}`,
      );
    });

    // Streaming: output chunk
    socket.on(streamChunkEvent, (payload: TerminalStreamChunkEvent) => {
      if (roomId !== null && payload.roomId !== roomId) return;
      const normalized = normalizeNewlines(payload.chunk);
      // Write with default foreground (white in dark mode, black in light mode)
      term.write(normalized);
      // Accumulate for AI output resolution
      aiOutputAccumRef.current += payload.chunk;
    });

    // Command complete
    socket.on(outputEvent, (payload: TerminalOutputEvent & { roomId?: number }) => {
      if (roomId !== null && payload.roomId !== roomId) return;

      if (!payload.streaming) {
        term.write("\r\x1b[K");
        term.writeln(
          `\x1b[90m[${payload.username}]\x1b[0m ${payload.command}`,
        );
        payload.output.split("\n").forEach((line) => term.writeln(line));
        aiOutputAccumRef.current += payload.output;
      }

      clearGhost();
      isExecutingRef.current = false;

      // Resolve the pending AI promise if one is waiting
      if (pendingAiResolveRef.current) {
        const resolve = pendingAiResolveRef.current;
        pendingAiResolveRef.current = null;
        const out = aiOutputAccumRef.current;
        aiOutputAccumRef.current = "";
        // Restore normal prompt, then resolve
        prompt();
        resolve(out);
      } else {
        prompt();
        term.write(inputBufferRef.current);
        reconcileTypingDisplay();
      }
    });

    // ── Local keyboard input ──────────────────────────────────────────────
    term.onData((data) => {
      if (isExecutingRef.current) return;
      const code = data.charCodeAt(0);

      if (code === 13) {
        clearGhost();
        const cmd = inputBufferRef.current.trim();
        inputBufferRef.current = "";
        setLocalIsTyping(false);
        emitTyping();
        if (!cmd) { term.write("\r\n"); prompt(); return; }
        isExecutingRef.current = true;
        term.write("\r\n");

        if (isRadarCommand(cmd)) {
          handleRadarCommand(term, cmd).finally(() => {
            isExecutingRef.current = false;
            prompt();
            term.write(inputBufferRef.current);
            reconcileTypingDisplay();
          });
        } else {
          socket.emit(
            commandEvent,
            roomId === null ? { command: cmd } : { roomId, command: cmd },
          );
        }
      } else if (code === 127) {
        if (ghostBufferRef.current.length > 0) clearGhost();
        if (inputBufferRef.current.length > 0) {
          const oldLen = inputBufferRef.current.length;
          inputBufferRef.current = inputBufferRef.current.slice(0, -1);
          eraseChars(term, oldLen);
          if (inputBufferRef.current.length > 0) {
            term.write(syntaxHighlight(inputBufferRef.current));
          }
          setLocalIsTyping(inputBufferRef.current.length > 0);
          reconcileTypingDisplay();
          emitTyping();
        }
      } else if (code >= 32) {
        if (ghostBufferRef.current.length > 0) clearGhost();
        const oldLen = inputBufferRef.current.length;
        inputBufferRef.current += data;
        eraseChars(term, oldLen);
        term.write(syntaxHighlight(inputBufferRef.current));
        setLocalIsTyping(true);
        reconcileTypingDisplay();
        emitTyping();
      }
    });

    // ── Banner ────────────────────────────────────────────────────────────
    term.writeln(
      roomId === null
        ? "\x1b[32m[REPs] Co-op Terminal session initialized.\x1b[0m"
        : "\x1b[32m[REPs] Private room terminal initialized.\x1b[0m",
    );
    term.writeln('\x1b[90mType "help" for commands. Aviation: radar --scan | radio --listen <id> | track --flight <id>\x1b[0m');
    prompt();

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("theme-change", onTheme);
      if (injectCommandRef) injectCommandRef.current = null;
      const clearTyping =
        roomId === null ? { buffer: "" } : { roomId, buffer: "" };
      socket.emit(typingEvent, clearTyping);
      if (roomId === null) socket.emit("terminal:leave");
      else                 socket.emit("room:leave", { roomId });
      socket.disconnect();
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, roomId]);

  // ── Typing bar (multi-typer collision) ───────────────────────────────────
  const remoteActive = Object.entries(liveTypers).filter(([, buf]) => buf.length > 0);
  const showMultiTyperBar =
    remoteActive.length >= 2 || (remoteActive.length === 1 && localIsTyping);

  const typingBarText = (() => {
    const names = remoteActive.map(([n]) => `[${n}]`);
    if (!names.length) return "";
    if (names.length === 1) return `${names[0]} is typing...`;
    if (names.length === 2) return `${names[0]} & ${names[1]} are typing...`;
    return `${names[0]}, ${names[1]} & ${names.length - 2} others are typing...`;
  })();

  return (
    <div className="h-full w-full flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 p-2 sm:p-4 min-h-0">
          <div ref={terminalRef} className="h-full w-full" />
        </div>
        {showMultiTyperBar && (
          <div className="shrink-0 border-t border-border bg-secondary/20 px-4 py-1.5 font-mono text-xs flex items-center gap-2">
            <span className="animate-pulse text-muted-foreground">▍</span>
            <span className="text-muted-foreground tracking-wider">{typingBarText}</span>
          </div>
        )}
      </div>
    </div>
  );
}
