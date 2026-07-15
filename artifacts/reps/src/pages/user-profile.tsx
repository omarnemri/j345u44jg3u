import { format } from "date-fns";
import { useGetMyFollowers, useGetMyFollowing, useGetMyLogs } from "@workspace/api-client-react";
import PortalShell from "@/components/portal-shell";
import { useCurrentUser } from "@/hooks/use-current-user";

function UserList({ title, users }: { title: string; users: { id: number; username: string }[] | undefined }) {
  return (
    <div className="border border-border bg-card flex flex-col">
      <div className="px-4 py-2 border-b border-border bg-secondary font-bold uppercase tracking-widest text-xs">
        {title} ({users?.length ?? 0})
      </div>
      <div className="max-h-64 overflow-y-auto">
        {users && users.length > 0 ? (
          users.map((u) => (
            <div key={u.id} className="px-4 py-2 border-b border-border last:border-b-0 text-sm uppercase tracking-wide">
              {u.username}
            </div>
          ))
        ) : (
          <div className="px-4 py-4 text-xs text-muted-foreground uppercase text-center">EMPTY</div>
        )}
      </div>
    </div>
  );
}

export default function UserProfilePage() {
  const { user } = useCurrentUser();
  const { data: followers } = useGetMyFollowers();
  const { data: following } = useGetMyFollowing();
  const { data: logs } = useGetMyLogs();

  return (
    <PortalShell>
      <div className="h-full overflow-y-auto p-6 md:p-8 flex flex-col gap-8">
        {user && (
          <>
            <div className="border border-primary/50 bg-card p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="text-2xl font-bold uppercase tracking-widest text-foreground">{user.username}</div>
                <span className="px-2 py-1 border border-primary text-primary text-xs uppercase font-bold">
                  {user.role}
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs uppercase tracking-widest text-muted-foreground">
                <div>
                  <div>Status</div>
                  <div className="text-foreground font-bold mt-1">{user.status}</div>
                </div>
                <div>
                  <div>Followers</div>
                  <div className="text-foreground font-bold mt-1">{followers?.length ?? 0}</div>
                </div>
                <div>
                  <div>Following</div>
                  <div className="text-foreground font-bold mt-1">{following?.length ?? 0}</div>
                </div>
                <div>
                  <div>Commands Run</div>
                  <div className="text-foreground font-bold mt-1">{logs?.length ?? 0}</div>
                </div>
              </div>
            </div>

            <div className="border border-border bg-card p-6 flex flex-col gap-3">
              <div className="font-bold uppercase tracking-widest text-primary text-sm">
                LEGAL_AGREEMENT_HISTORY
              </div>
              {user.contractAccepted ? (
                <div className="text-sm text-foreground uppercase tracking-wider">
                  ✓ Accepted on{" "}
                  {user.contractAcceptedAt
                    ? format(new Date(user.contractAcceptedAt), "yyyy-MM-dd HH:mm:ss")
                    : "unknown time"}
                </div>
              ) : (
                <div className="text-sm text-destructive uppercase tracking-wider">Not yet accepted</div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <UserList title="FOLLOWERS" users={followers} />
              <UserList title="FOLLOWING" users={following} />
            </div>
          </>
        )}
      </div>
    </PortalShell>
  );
}
