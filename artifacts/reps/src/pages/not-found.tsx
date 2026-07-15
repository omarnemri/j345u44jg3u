import React from "react";
import { Link } from "wouter";
import { ThemeToggle } from "@/components/theme-toggle";

export default function NotFound() {
  return (
    <div className="min-h-[100dvh] bg-background flex flex-col items-center justify-center relative overflow-hidden font-mono p-6 text-center">
      <div className="absolute inset-0 scanlines pointer-events-none" />
      <div className="absolute top-4 right-4 z-20"><ThemeToggle /></div>
      
      <div className="text-6xl font-bold text-foreground mb-4 tracking-tighter">404</div>
      <div className="text-xl text-primary bg-primary/10 px-4 py-2 border-l-4 border-primary mb-8 uppercase tracking-widest font-bold">
        ENDPOINT_NOT_FOUND
      </div>
      <p className="text-muted-foreground mb-12 max-w-md uppercase text-sm tracking-widest leading-relaxed">
        &gt; The requested resource is off-grid or has been scrubbed. Return to a known safe zone.
      </p>
      <Link href="/" className="px-8 py-3 border border-border hover:bg-secondary uppercase tracking-widest font-bold transition-colors">
        [ABORT]
      </Link>
    </div>
  );
}
