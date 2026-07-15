import { useEffect, useRef } from "react";
import { Terminal as XTerminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { isRadarCommand, handleRadarCommand } from "@/lib/radar-commands";

const LIGHT_ACCENT = "#1B5E20";
const DARK_ACCENT = "#39FF14";

function terminalTheme(isDark: boolean) {
  const accent = isDark ? DARK_ACCENT : LIGHT_ACCENT;
  return {
    background: isDark ? "#000000" : "#ffffff",
    foreground: isDark ? "#ffffff" : "#000000",
    cursor: isDark ? "#ffffff" : "#000000",
    cyan: accent,
    brightCyan: accent,
    green: isDark ? "#39FF14" : "#1B5E20",
    brightGreen: isDark ? "#39FF14" : "#1B5E20",
    selectionBackground: isDark ? "rgba(57, 255, 20, 0.25)" : "rgba(27, 94, 32, 0.15)",
  };
}

function normalizeNewlines(raw: string): string {
  return raw.replace(/\r?\n/g, "\r\n");
}

/**
 * Isolated single-user terminal. Commands stream only to this socket —
 * no other operative can see or interact with what is typed here.
 * All commands are still forensically logged server-side.
 */
export default function SoloTerminalView({ username }: { username: string }) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!terminalRef.current) return;

    const isDark = document.documentElement.classList.contains("dark");
    const isMobile = window.innerWidth < 768;

    const term = new XTerminal({
      theme: terminalTheme(isDark),
      fontFamily: '"Spline Sans Mono", monospace',
      fontSize: isMobile ? 12 : 14,
      cursorBlink: true,
      scrollback: 10000,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    fitAddon.fit();

    const handleResize = () => fitAddon.fit();
    window.addEventListener("resize", handleResize);

    const handleTheme = () => {
      const dark = document.documentElement.classList.contains("dark");
      term.options.theme = terminalTheme(dark);
    };
    window.addEventListener("theme-change", handleTheme);

    const socket = io({ path: "/api/socket.io/", withCredentials: true });
    socketRef.current = socket;

    let inputBuffer = "";
    let isExecuting = false;

    const prompt = () => {
      term.write(`\r\n\x1b[32m${username}@reps\x1b[0m:~[SOLO]$ `);
    };

    term.writeln("\x1b[32m[REPs] SOLO_TERMINAL — Private isolated session.\x1b[0m");
    term.writeln("\x1b[90mCommands execute on the real system. No other operative can see this session.\x1b[0m");
    term.writeln('\x1b[90mType "help" for commands. Aviation: radar --scan | radio --listen <id> | track --flight <id>\x1b[0m');
    prompt();

    socket.on("solo:stream:start", (payload: { username: string; command: string }) => {
      term.write("\r\x1b[K");
      term.writeln(`\x1b[90m[${payload.username}]\x1b[0m ${payload.command}`);
    });

    socket.on("solo:stream", (payload: { chunk: string }) => {
      term.write(normalizeNewlines(payload.chunk));
    });

    socket.on("solo:output", () => {
      prompt();
      term.write(inputBuffer);
      isExecuting = false;
    });

    term.onData((data) => {
      if (isExecuting) return;
      const code = data.charCodeAt(0);

      if (code === 13) {
        const cmd = inputBuffer.trim();
        inputBuffer = "";
        if (!cmd) {
          term.write("\r\n");
          prompt();
          return;
        }
        isExecuting = true;
        term.write("\r\n");

        if (isRadarCommand(cmd)) {
          handleRadarCommand(term, cmd).finally(() => {
            isExecuting = false;
            prompt();
          });
        } else {
          socket.emit("solo:command", { command: cmd });
        }
      } else if (code === 127) {
        if (inputBuffer.length > 0) {
          inputBuffer = inputBuffer.slice(0, -1);
          term.write("\b \b");
        }
      } else if (code < 32) {
        // ignore control characters
      } else {
        inputBuffer += data;
        term.write(data);
      }
    });

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("theme-change", handleTheme);
      socket.disconnect();
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  return (
    <div className="h-full w-full p-4">
      <div ref={terminalRef} className="h-full w-full" />
    </div>
  );
}
