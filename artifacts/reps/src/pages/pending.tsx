import React from "react";
import { Link } from "wouter";
import { ThemeToggle } from "@/components/theme-toggle";

export default function PendingPage() {
  return (
    <div className="min-h-[100dvh] bg-background flex flex-col items-center justify-center relative overflow-hidden font-mono p-6 text-center">
      <div className="absolute inset-0 scanlines pointer-events-none" />
      <div className="absolute top-4 right-4 z-20"><ThemeToggle /></div>
      
      <div className="border border-border bg-card p-8 max-w-md w-full shadow-xl z-10 flex flex-col gap-6">
        <div className="uppercase tracking-widest text-primary font-bold border-b border-border pb-4 text-left">
          STATUS: PENDING_REVIEW
        </div>
        <p className="text-muted-foreground text-sm text-left leading-relaxed uppercase tracking-wider">
          &gt; Your account is pending Owner approval.
          <br /><br />
          &gt; No further action is needed. Once the Owner approves your account from the admin dashboard, you can log in with the credentials you just created.
        </p>
        <Link href="/sign-in" className="mt-4 px-4 py-2 border border-border text-foreground hover:bg-secondary uppercase tracking-widest text-xs transition-colors self-start font-bold">
          [BACK_TO_SIGN_IN]
        </Link>
      </div>
    </div>
  );
}
