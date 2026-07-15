import React, { useState } from "react";
import { Link, useLocation } from "wouter";
import { useRegister, ApiError } from "@workspace/api-client-react";
import { ThemeToggle } from "@/components/theme-toggle";

export default function SignUpPage() {
  const [, setLocation] = useLocation();
  const register = useRegister();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    register.mutate(
      { data: { username, email, password } },
      {
        onSuccess: (user) => {
          if (user.status === "approved") {
            setLocation("/sign-in");
            return;
          }
          setLocation("/pending");
        },
        onError: (err) => {
          if (err instanceof ApiError && (err.status === 409 || err.status === 400)) {
            setError(err.message.split(": ").slice(1).join(": ") || err.message);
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
            <h1 className="text-xl font-bold uppercase tracking-widest bg-primary text-primary-foreground inline-block self-start px-2 py-1 mb-2">ACCESS_REQ</h1>
            <p className="text-muted-foreground uppercase tracking-widest text-xs">Account requires Owner approval</p>
          </div>

          {error && (
            <div className="border border-primary text-primary bg-primary/10 p-3 text-xs uppercase tracking-widest font-bold">
              &gt; {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="username" className="uppercase tracking-widest text-muted-foreground text-xs">
                Operative_Alias
              </label>
              <input
                id="username"
                type="text"
                required
                minLength={3}
                maxLength={32}
                pattern="[a-zA-Z0-9_.-]+"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="bg-input border border-border text-foreground px-3 py-2 focus:outline-none focus:border-primary transition-colors"
              />
            </div>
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
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-input border border-border text-foreground px-3 py-2 focus:outline-none focus:border-primary transition-colors"
              />
              <span className="text-xs text-muted-foreground uppercase tracking-widest">MIN_8_CHARS</span>
            </div>
            <button
              type="submit"
              disabled={register.isPending}
              className="mt-4 px-6 py-3 bg-foreground text-background font-bold uppercase tracking-widest hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
            >
              {register.isPending ? "SUBMITTING..." : "INITIATE_PROTOCOL"}
            </button>
          </form>

          <div className="border-t border-border pt-4 mt-2">
            <p className="text-xs text-muted-foreground uppercase tracking-widest flex justify-between">
              <span>Already verified?</span>
              <Link href="/sign-in" className="text-primary hover:underline font-bold">
                [SIGN_IN]
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
