import { useRef, useState } from "react";
import PortalShell from "@/components/portal-shell";
import TerminalView, { type InjectFn } from "@/components/terminal-view";
import AiPanel from "@/components/ai-panel";
import { useCurrentUser } from "@/hooks/use-current-user";

/**
 * CO-OP terminal page with the AI_OPERATIVE_AGENT panel.
 *
 * Layout
 * ──────
 * Desktop (≥ md): side-by-side — terminal takes all remaining space,
 *   AI panel is a fixed-width sidebar.
 * Mobile (< md): tab-bar toggles between TERMINAL and AI_AGENT views so
 *   the full viewport is always given to whichever is active.
 */
export default function PortalPage() {
  const { user } = useCurrentUser();
  const injectRef = useRef<InjectFn | null>(null);
  const [mobileView, setMobileView] = useState<"terminal" | "ai">("terminal");

  return (
    <PortalShell>
      {user && (
        <div className="h-full flex flex-col">
          {/* ── Top bar ─────────────────────────────────────────────── */}
          <div className="h-10 flex items-center px-4 border-b border-border shrink-0 gap-3">
            <span className="font-bold tracking-widest uppercase bg-primary text-primary-foreground px-2 py-0.5 text-xs">
              CO-OP_TERMINAL
            </span>
            <span className="uppercase tracking-widest text-primary text-xs border border-primary px-2 py-0.5 font-bold hidden md:inline-block">
              STATUS: SECURE
            </span>

            {/* Mobile tab switcher */}
            <div className="ml-auto flex md:hidden gap-1 font-mono text-xs">
              <button
                onClick={() => setMobileView("terminal")}
                className={`px-2 py-1 border-b-2 uppercase tracking-widest font-bold transition-colors ${
                  mobileView === "terminal"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                [TERMINAL]
              </button>
              <button
                onClick={() => setMobileView("ai")}
                className={`px-2 py-1 border-b-2 uppercase tracking-widest font-bold transition-colors ${
                  mobileView === "ai"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                [AI_AGENT]
              </button>
            </div>
          </div>

          {/* ── Content area ────────────────────────────────────────── */}
          <div className="flex-1 min-h-0 flex">
            {/* Terminal — always mounted (keeps socket alive), hidden on mobile when AI tab active */}
            <div
              className={`flex-1 min-w-0 min-h-0 ${
                mobileView === "ai" ? "hidden md:flex" : "flex"
              } flex-col`}
            >
              <TerminalView
                username={user.username}
                roomId={null}
                injectCommandRef={injectRef}
              />
            </div>

            {/* AI Panel — sidebar on desktop, full-pane on mobile when AI tab active */}
            <div
              className={`${
                mobileView === "terminal" ? "hidden md:flex" : "flex"
              } flex-col w-full md:w-72 xl:w-80 shrink-0 md:border-l border-border min-h-0`}
            >
              <AiPanel injectCommandRef={injectRef} />
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
