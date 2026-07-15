import React, { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useLogin, getGetMeQueryKey, ApiError } from "@workspace/api-client-react";
import { ThemeToggle } from "@/components/theme-toggle";

export default function SignInPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const login = useLogin();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    login.mutate(
      { data: { email, password } },
      {
        onSuccess: (user) => {
          queryClient.setQueryData(getGetMeQueryKey(), user);
          setLocation("/portal");
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 403) {
            const status = (err.data as { status?: string } | null)?.status;
            if (status === "pending") {
              setLocation("/pending");
              return;
            }
            if (status === "rejected") {
              setError("ERR_ACCESS_REJECTED: Consult owner.");
              return;
            }
          }
          if (err instanceof ApiError && err.status === 401) {
            setError("ERR_INVALID_CREDENTIALS");
            return;
          }
          setError("ERR_UNKNOWN_FAILURE");
        },
      },
    );
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-background px-4 relative overflow-hidden font-mono text-sm">
      <div className="absolute inset-0 scanlines pointer-events-none" />
      <div className="absolute top-4 right-4 z-20"><ThemeToggle /></div>

      <div className="z-10 w-full max-w-[400px] bg-card border border-border shadow-2xl">
        <div className="p-6 flex flex-col gap-6">
          <div className="flex flex-col gap-1 border-b border-border pb-4">
            <h1 className="text-xl font-bold uppercase tracking-widest bg-primary text-primary-foreground inline-block self-start px-2 py-1 mb-2">AUTH_PORTAL</h1>
            <p className="text-muted-foreground uppercase tracking-widest text-xs">Enter credentials to proceed</p>
          </div>

          {error && (
            <div className="border border-primary text-primary bg-primary/10 p-3 text-xs uppercase tracking-widest font-bold">
              &gt; {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="email" className="uppercase tracking-widest text-muted-foreground text-xs">
                Target_Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-input border border-border text-foreground px-3 py-2 focus:outline-none focus:border-primary transition-colors"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="password" className="uppercase tracking-widest text-muted-foreground text-xs">
                Passphrase
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-input border border-border text-foreground px-3 py-2 focus:outline-none focus:border-primary transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={login.isPending}
              className="mt-4 px-6 py-3 bg-foreground text-background font-bold uppercase tracking-widest hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
            >
              {login.isPending ? "AUTHENTICATING..." : "EXECUTE_LOGIN"}
            </button>
          </form>

          <div className="border-t border-border pt-4 mt-2">
            <p className="text-xs text-muted-foreground uppercase tracking-widest flex justify-between">
              <span>No access?</span>
              <Link href="/sign-up" className="text-primary hover:underline font-bold">
                [REQ_ACCOUNT]
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
