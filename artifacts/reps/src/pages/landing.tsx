import React from "react";
import { Link } from "wouter";
import { useHealthCheck } from "@workspace/api-client-react";
import { ThemeToggle } from "@/components/theme-toggle";

export default function LandingPage() {
  const { data: health } = useHealthCheck();

  return (
    <div className="min-h-[100dvh] bg-background flex flex-col font-mono text-sm relative overflow-hidden">
      <div className="absolute inset-0 scanlines pointer-events-none" />
      
      <header className="flex items-center justify-between p-4 z-10 border-b border-border bg-background">
        <div className="flex items-center gap-4">
          <span className="font-bold text-lg tracking-widest uppercase bg-primary text-primary-foreground px-2 py-1">REPs</span>
          <span className="text-muted-foreground uppercase tracking-widest hidden sm:inline-block">Recon &amp; Exploitation Platform</span>
        </div>
        <div className="flex items-center gap-4">
          <ThemeToggle />
          <Link href="/sign-in" className="uppercase tracking-widest hover:text-primary transition-colors">
            [SIGN_IN]
          </Link>
          <Link href="/sign-up" className="uppercase tracking-widest text-primary hover:bg-primary hover:text-primary-foreground px-2 py-1 border border-primary transition-colors">
            [REQ_ACCESS]
          </Link>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-6 text-center z-10">
        <div className="border border-border bg-card p-8 md:p-12 max-w-2xl w-full text-left flex flex-col gap-6 shadow-2xl">
          <div className="flex justify-between items-end border-b border-border pb-4">
            <h1 className="text-2xl md:text-4xl font-bold uppercase tracking-tighter">
              Authorized<br/>Access Only
            </h1>
            <span className="text-xs text-muted-foreground font-bold">SYS.VER.0.1.0</span>
          </div>
          
          <div className="space-y-4 text-muted-foreground leading-relaxed uppercase tracking-wider">
            <p>
              &gt; STRICT PROTOCOL ENFORCED.
            </p>
            <p>
              &gt; ALL ACTIVITY WITHIN THIS PERIMETER IS LOGGED, MONITORED, AND AUDITED.
            </p>
            <p>
              &gt; UNAUTHORIZED ATTEMPTS TO BYPASS SECURITY CONTROLS WILL BE RECORDED.
            </p>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-4">
            <Link href="/sign-up" className="px-6 py-3 bg-primary text-primary-foreground font-bold uppercase tracking-widest text-center hover:bg-transparent hover:text-primary border border-primary transition-all">
              INITIATE_HANDSHAKE
            </Link>
          </div>
        </div>
      </main>

      <footer className="p-4 border-t border-border flex justify-between items-center z-10 bg-background text-xs uppercase tracking-widest">
        <span className="text-muted-foreground">© {new Date().getFullYear()} REPs.</span>
        <span className="flex items-center gap-2">
          SYS_STATUS: 
          {health?.status === "ok" ? (
            <span className="text-primary font-bold">ONLINE</span>
          ) : (
            <span className="text-muted-foreground animate-pulse">CONNECTING...</span>
          )}
        </span>
      </footer>
    </div>
  );
}
