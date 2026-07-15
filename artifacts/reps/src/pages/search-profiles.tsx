import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  useSearchUsers,
  useFollowUser,
  useUnfollowUser,
  getSearchUsersQueryKey,
  getGetMyMutualsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import PortalShell from "@/components/portal-shell";

export default function SearchProfilesPage() {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const { data: users, isLoading } = useSearchUsers({ q: debounced });
  const queryClient = useQueryClient();
  const followUser = useFollowUser();
  const unfollowUser = useUnfollowUser();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getSearchUsersQueryKey({ q: debounced }) });
    queryClient.invalidateQueries({ queryKey: getGetMyMutualsQueryKey() });
  };

  return (
    <PortalShell>
      <div className="h-full overflow-y-auto p-6 md:p-8 flex flex-col gap-6">
        <div className="text-lg font-bold uppercase tracking-widest text-primary">SEARCH_PROFILES</div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="SEARCH_BY_USERNAME..."
          className="bg-input border border-border px-4 py-2 text-sm outline-none focus:border-primary uppercase tracking-wider max-w-md"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {isLoading ? (
            <div className="text-xs text-muted-foreground uppercase tracking-widest">SCANNING_DATABASE...</div>
          ) : users && users.length > 0 ? (
            users.map((u) => (
              <div key={u.id} className="border border-border bg-card p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase text-foreground">{u.username}</span>
                  <span className="text-xs px-1.5 py-0.5 border border-border text-muted-foreground uppercase">
                    {u.role}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider">
                  Joined {format(new Date(u.createdAt), "yyyy-MM-dd")}
                </div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider flex gap-4">
                  <span>{u.followersCount} followers</span>
                  <span>{u.followingCount} following</span>
                </div>
                {u.isMutual && (
                  <div className="text-xs text-primary font-bold uppercase tracking-widest">
                    ✓ MUTUAL — eligible for private rooms
                  </div>
                )}
                <button
                  onClick={() => {
                    if (u.isFollowing) {
                      unfollowUser.mutate({ id: u.id }, { onSuccess: invalidate });
                    } else {
                      followUser.mutate({ id: u.id }, { onSuccess: invalidate });
                    }
                  }}
                  className={`mt-1 px-3 py-1.5 text-xs uppercase font-bold tracking-widest border transition-colors ${
                    u.isFollowing
                      ? "border-border text-foreground hover:border-destructive hover:text-destructive"
                      : "border-primary text-primary hover:bg-primary hover:text-primary-foreground"
                  }`}
                >
                  {u.isFollowing ? "[UNFOLLOW]" : "[FOLLOW]"}
                </button>
              </div>
            ))
          ) : (
            <div className="text-xs text-muted-foreground uppercase tracking-widest">NO_OPERATIVES_FOUND</div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}
