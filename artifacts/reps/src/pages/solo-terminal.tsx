import PortalShell from "@/components/portal-shell";
import SoloTerminalView from "@/components/solo-terminal-view";
import { useCurrentUser } from "@/hooks/use-current-user";

export default function SoloTerminalPage() {
  const { user } = useCurrentUser();

  return (
    <PortalShell>
      {user && (
        <div className="h-full flex flex-col">
          <div className="h-10 flex items-center px-4 border-b border-border shrink-0 gap-3">
            <span className="font-bold tracking-widest uppercase bg-primary text-primary-foreground px-2 py-0.5 text-xs">
              SOLO_TERMINAL
            </span>
            <span className="uppercase tracking-widest text-xs text-muted-foreground border border-border px-2 py-0.5">
              ISOLATED · PRIVATE
            </span>
            <span className="ml-auto text-xs text-muted-foreground uppercase tracking-widest hidden md:block">
              No other operative can see this session
            </span>
          </div>
          <div className="flex-1 min-h-0">
            <SoloTerminalView username={user.username} />
          </div>
        </div>
      )}
    </PortalShell>
  );
}
