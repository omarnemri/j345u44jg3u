import React, { useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAcceptContract,
  useLogout,
  useListMyRooms,
  getGetMeQueryKey,
  getListMyRoomsQueryKey,
} from "@workspace/api-client-react";
import { useCurrentUser } from "@/hooks/use-current-user";
import { ThemeToggle } from "./theme-toggle";

function useSignOut() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const logout = useLogout();

  return () => {
    logout.mutate(undefined, {
      onSettled: () => {
        queryClient.clear();
        setLocation("/sign-in");
      },
    });
  };
}

function GateScreen({
  title,
  tone,
  message,
  onSignOut,
}: {
  title: string;
  tone: "primary" | "destructive";
  message: React.ReactNode;
  onSignOut: () => void;
}) {
  const borderColor = tone === "primary" ? "border-border" : "border-destructive/50";
  const titleColor = tone === "primary" ? "text-primary border-border" : "text-destructive border-destructive/30";
  return (
    <div className="min-h-[100dvh] bg-background flex flex-col items-center justify-center relative overflow-hidden font-mono p-6 text-center">
      <div className="absolute inset-0 scanlines pointer-events-none" />
      <div className={`border ${borderColor} bg-card p-8 max-w-md w-full shadow-xl z-10 flex flex-col gap-6`}>
        <div className={`uppercase tracking-widest font-bold border-b pb-4 text-left ${titleColor}`}>{title}</div>
        <p className="text-muted-foreground text-sm text-left leading-relaxed uppercase tracking-wider">
          {message}
        </p>
        <button
          onClick={onSignOut}
          className="mt-4 px-4 py-2 border border-border text-foreground hover:bg-secondary uppercase tracking-widest text-xs transition-colors self-start font-bold"
        >
          [LOGOUT]
        </button>
      </div>
    </div>
  );
}

function ContractModal({ user }: { user: { username: string } }) {
  const queryClient = useQueryClient();
  const acceptContract = useAcceptContract();
  const isAcceptingRef = useRef(false);
  const signOut = useSignOut();

  const handleAccept = () => {
    if (isAcceptingRef.current) return;
    isAcceptingRef.current = true;
    acceptContract.mutate(undefined, {
      onSuccess: (updatedUser) => {
        queryClient.setQueryData(getGetMeQueryKey(), updatedUser);
      },
      onSettled: () => {
        isAcceptingRef.current = false;
      },
    });
  };

  return (
    <div className="min-h-[100dvh] bg-background flex flex-col items-center justify-center relative overflow-hidden font-mono p-4 md:p-12">
      <div className="absolute inset-0 scanlines pointer-events-none" />
      <div className="max-w-3xl w-full bg-card border border-primary/50 shadow-2xl z-10 flex flex-col">
        <div className="bg-primary text-primary-foreground p-4 font-bold uppercase tracking-widest text-lg">
          LEGAL_AGREEMENT_REQUIRED
        </div>
        <div className="p-8 flex flex-col gap-8">
          <div className="bg-secondary/30 border border-border p-6 text-sm text-foreground leading-relaxed uppercase tracking-wider">
            &gt; This platform is strictly for educational purposes.
            <br />
            <br />
            &gt; Any unauthorized scanning or attacking of external networks/devices is strictly prohibited.
            <br />
            <br />
            &gt; The user bears full civil and criminal liability, and the Owner reserves the right to take legal
            action and provide activity logs to law enforcement in case of misuse.
          </div>
          <div className="w-full flex flex-col md:flex-row items-center justify-between gap-6 border-t border-border pt-6">
            <div className="text-xs text-muted-foreground uppercase tracking-widest">
              [WARNING: PROCEEDING LOGS YOUR ACCEPTANCE]
            </div>
            <div className="flex gap-4 w-full md:w-auto">
              <button
                onClick={signOut}
                className="flex-1 md:flex-none px-6 py-3 border border-border text-foreground hover:bg-secondary uppercase tracking-widest text-sm font-bold transition-colors"
              >
                [DECLINE_&_EXIT]
              </button>
              <button
                onClick={handleAccept}
                disabled={acceptContract.isPending}
                className="flex-1 md:flex-none px-6 py-3 bg-primary text-primary-foreground uppercase tracking-widest text-sm font-bold hover:bg-transparent hover:text-primary border border-primary transition-colors disabled:opacity-50"
              >
                {acceptContract.isPending ? "RECORDING..." : "I_AGREE_AND_ACCEPT"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const NAV_ITEMS = [
  { href: "/portal", label: "TERMINAL" },
  { href: "/portal/solo", label: "SOLO_TERMINAL" },
  { href: "/portal/radar", label: "RADAR_MAP" },
  { href: "/portal/chat", label: "TEAM_CHAT" },
  { href: "/portal/search", label: "SEARCH_PROFILES" },
  { href: "/portal/profile", label: "USER_PROFILE" },
  { href: "/portal/settings", label: "SETTINGS" },
];

function NavLink({
  href,
  label,
  active,
  onClick,
}: {
  href: string;
  label: string;
  active: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`px-3 py-2 uppercase tracking-widest text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
        active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      [{label}]
    </Link>
  );
}

function MobileNavLink({
  href,
  label,
  active,
  onClick,
}: {
  href: string;
  label: string;
  active: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`block px-4 py-3 text-xs uppercase tracking-widest font-bold border-b border-border last:border-b-0 transition-colors ${
        active
          ? "text-primary bg-primary/5 border-l-2 border-l-primary pl-3"
          : "text-muted-foreground hover:text-foreground hover:bg-secondary/30"
      }`}
    >
      [{label}]
    </Link>
  );
}

/**
 * Persistent shell for every authenticated area of the app: handles the
 * pending/rejected/contract gate, then renders the top nav (terminal,
 * solo terminal, team chat, search, profile, settings, + live private-room
 * links) around whatever page content is passed in.
 *
 * On mobile the nav collapses behind a [MENU] toggle; on md+ it stays as
 * a horizontal scrollable bar.
 */
export default function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useCurrentUser();
  const [location] = useLocation();
  const signOut = useSignOut();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { data: rooms } = useListMyRooms({
    query: { queryKey: getListMyRoomsQueryKey(), enabled: !!user && user.status === "approved" },
  });

  const closeMobileNav = () => setMobileNavOpen(false);

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center font-mono text-sm text-primary uppercase tracking-widest relative overflow-hidden">
        <div className="absolute inset-0 scanlines pointer-events-none" />
        <span className="animate-pulse">&gt; AUTHENTICATING_IDENTITY...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center font-mono text-sm text-destructive uppercase tracking-widest relative overflow-hidden">
        <div className="absolute inset-0 scanlines pointer-events-none" />
        &gt; VERIFICATION_FAILED
      </div>
    );
  }

  if (user.status === "pending") {
    return (
      <GateScreen
        title="STATUS: PENDING_REVIEW"
        tone="primary"
        onSignOut={signOut}
        message={
          <>
            &gt; Your request to access the platform is pending administrative approval.
            <br />
            <br />
            &gt; You will be notified once a decision has been made.
          </>
        }
      />
    );
  }

  if (user.status === "rejected") {
    return (
      <GateScreen
        title="STATUS: ACCESS_DENIED"
        tone="destructive"
        onSignOut={signOut}
        message={
          <>
            &gt; Your access request has been rejected by the administrator.
            <br />
            <br />
            &gt; You are not authorized to view or interact with this environment.
          </>
        }
      />
    );
  }

  if (!user.contractAccepted) {
    return <ContractModal user={user} />;
  }

  // Build the full list of nav items including rooms + admin
  const allNavItems = [
    ...NAV_ITEMS,
    ...(rooms && rooms.length > 0
      ? rooms.map((r) => ({ href: `/portal/rooms/${r.id}`, label: r.name }))
      : []),
    ...(user.role === "admin" ? [{ href: "/admin", label: "ADMIN" }] : []),
  ];

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-background font-mono text-sm relative overflow-hidden">
      <div className="absolute inset-0 scanlines pointer-events-none opacity-20 z-0" />

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="border-b border-border bg-card z-20 shrink-0">
        <div className="h-12 flex items-center px-4 gap-3">
          {/* Logo */}
          <span className="font-bold tracking-widest uppercase bg-primary text-primary-foreground px-2 py-1 text-xs shrink-0">
            REPs
          </span>

          {/* Desktop nav */}
          <nav className="hidden md:flex flex-1 items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.href} {...item} active={location === item.href} />
            ))}
            {rooms && rooms.length > 0 && (
              <>
                <span className="text-muted-foreground/40 px-1">|</span>
                {rooms.map((room) => (
                  <NavLink
                    key={room.id}
                    href={`/portal/rooms/${room.id}`}
                    label={room.name}
                    active={location === `/portal/rooms/${room.id}`}
                  />
                ))}
              </>
            )}
            {user.role === "admin" && (
              <>
                <span className="text-muted-foreground/40 px-1">|</span>
                <NavLink href="/admin" label="ADMIN" active={location === "/admin"} />
              </>
            )}
          </nav>

          {/* Mobile: spacer + current page label */}
          <div className="flex-1 md:hidden flex items-center overflow-hidden">
            <span className="text-xs uppercase tracking-widest text-primary font-bold truncate">
              {allNavItems.find((i) => i.href === location)?.label ?? "REPS"}
            </span>
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-2 md:gap-4 shrink-0">
            <ThemeToggle />
            <span className="text-muted-foreground uppercase tracking-widest hidden md:inline-block text-xs">
              OP: <span className="text-primary font-bold">{user.username}</span>
            </span>
            <button
              onClick={signOut}
              className="uppercase tracking-widest text-xs hover:text-destructive transition-colors border border-transparent hover:border-destructive px-2 py-1 font-bold hidden md:block"
            >
              [DISCONNECT]
            </button>

            {/* Mobile: hamburger */}
            <button
              onClick={() => setMobileNavOpen((v) => !v)}
              className="md:hidden uppercase tracking-widest text-xs font-bold px-2 py-1 border border-border hover:bg-secondary transition-colors"
              aria-label="Toggle navigation"
            >
              {mobileNavOpen ? "[✕]" : "[≡]"}
            </button>
          </div>
        </div>

        {/* Mobile nav drawer */}
        {mobileNavOpen && (
          <nav className="md:hidden border-t border-border bg-card overflow-y-auto max-h-[60dvh]">
            <div className="px-4 py-2 text-[10px] uppercase tracking-widest text-muted-foreground border-b border-border">
              OP: <span className="text-primary font-bold">{user.username}</span>
            </div>
            {allNavItems.map((item) => (
              <MobileNavLink
                key={item.href}
                {...item}
                active={location === item.href}
                onClick={closeMobileNav}
              />
            ))}
            <button
              onClick={() => {
                closeMobileNav();
                signOut();
              }}
              className="w-full text-left px-4 py-3 text-xs uppercase tracking-widest font-bold text-muted-foreground hover:text-destructive hover:bg-secondary/30 transition-colors border-t border-border"
            >
              [DISCONNECT]
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1 min-h-0 z-10 relative">{children}</main>
    </div>
  );
}
