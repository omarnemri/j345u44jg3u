import { useState } from "react";
import { useChangePassword } from "@workspace/api-client-react";
import PortalShell from "@/components/portal-shell";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useTheme } from "@/hooks/use-theme";

export default function SettingsPage() {
  const { user } = useCurrentUser();
  const { theme, setTheme } = useTheme();
  const changePassword = useChangePassword();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }

    changePassword.mutate(
      { data: { currentPassword, newPassword } },
      {
        onSuccess: () => {
          setSuccess(true);
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
        },
        onError: (err: any) => {
          setError(err?.data?.error ?? err?.message ?? "Failed to change password");
        },
      },
    );
  };

  return (
    <PortalShell>
      <div className="h-full overflow-y-auto p-6 md:p-8 flex flex-col gap-8 max-w-xl">
        <div className="text-lg font-bold uppercase tracking-widest text-primary">SETTINGS</div>

        <div className="border border-border bg-card p-6 flex flex-col gap-4">
          <div className="font-bold uppercase tracking-widest text-sm">DISPLAY_MODE</div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground uppercase tracking-wider">
              Current: {theme === "dark" ? "DARK_MODE" : "LIGHT_MODE"}
            </span>
            <button
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="px-4 py-2 border border-border uppercase text-xs font-bold tracking-widest hover:bg-secondary transition-colors"
            >
              SWITCH_TO_{theme === "light" ? "DARK" : "LIGHT"}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="border border-border bg-card p-6 flex flex-col gap-4">
          <div className="font-bold uppercase tracking-widest text-sm">CHANGE_PASSWORD</div>
          {user && (
            <div className="text-xs text-muted-foreground uppercase tracking-wider">
              Operative: <span className="text-primary font-bold">{user.username}</span>
            </div>
          )}
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="CURRENT_PASSWORD"
            required
            className="bg-input border border-border px-3 py-2 text-sm outline-none focus:border-primary tracking-wider"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="NEW_PASSWORD (min. 8 chars)"
            required
            className="bg-input border border-border px-3 py-2 text-sm outline-none focus:border-primary tracking-wider"
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="CONFIRM_NEW_PASSWORD"
            required
            className="bg-input border border-border px-3 py-2 text-sm outline-none focus:border-primary tracking-wider"
          />
          {error && <div className="text-xs text-destructive uppercase tracking-wider">{error}</div>}
          {success && <div className="text-xs text-primary uppercase tracking-wider">Password updated.</div>}
          <button
            type="submit"
            disabled={changePassword.isPending}
            className="self-start px-4 py-2 bg-primary text-primary-foreground uppercase text-xs font-bold tracking-widest hover:bg-transparent hover:text-primary border border-primary transition-colors disabled:opacity-50"
          >
            {changePassword.isPending ? "UPDATING..." : "[UPDATE_PASSWORD]"}
          </button>
        </form>
      </div>
    </PortalShell>
  );
}
