import React, { useState, useEffect } from "react";
import { 
  useGetAdminStats, 
  useListUsers, 
  useListAllLogs, 
  useApproveUser, 
  useRejectUser,
  useLogout,
  getListUsersQueryKey,
  getListAllLogsQueryKey
} from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useCurrentUser } from "@/hooks/use-current-user";
import { ThemeToggle } from "@/components/theme-toggle";

export default function AdminPage() {
  const { user, isLoading: userLoading } = useCurrentUser();
  const [, setLocation] = useLocation();
  const [activeTab, setActiveTab] = useState<"users" | "logs">("users");
  const queryClientForAuth = useQueryClient();
  const logout = useLogout();

  const handleSignOut = () => {
    logout.mutate(undefined, {
      onSettled: () => {
        queryClientForAuth.clear();
        setLocation("/sign-in");
      },
    });
  };

  useEffect(() => {
    if (!userLoading && user && user.role !== "admin") {
      setLocation("/portal");
    }
  }, [user, userLoading, setLocation]);

  if (userLoading || !user || user.role !== "admin") {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center font-mono text-sm text-primary uppercase tracking-widest relative">
        <div className="absolute inset-0 scanlines pointer-events-none opacity-50" />
        <span className="animate-pulse">&gt; VERIFYING_CLEARANCE...</span>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-background flex flex-col font-mono text-sm relative">
      <div className="absolute inset-0 scanlines pointer-events-none opacity-20 z-0" />
      <header className="h-16 border-b border-border bg-card flex items-center px-6 sticky top-0 z-20 shrink-0">
        <div className="flex items-center gap-4">
          <span className="font-bold tracking-widest uppercase bg-primary text-primary-foreground px-2 py-1">OVERWATCH_ADMIN</span>
        </div>
        <div className="ml-auto flex items-center gap-6">
          <ThemeToggle />
          <span className="text-muted-foreground uppercase tracking-widest hidden md:inline-block">
            OP: <span className="text-primary font-bold">{user.username}</span>
          </span>
          <button
            onClick={handleSignOut}
            className="uppercase tracking-widest hover:text-destructive transition-colors border border-transparent hover:border-destructive px-2 py-1 font-bold"
          >
            [SIGN_OUT]
          </button>
        </div>
      </header>

      <main className="flex-1 p-6 md:p-8 w-full flex flex-col gap-8 z-10">
        <AdminStatsStrip />

        <div className="flex gap-4 border-b border-border overflow-x-auto pb-2">
          <button 
            onClick={() => setActiveTab("users")}
            className={`px-4 py-2 font-bold uppercase tracking-wider transition-colors border-b-2 ${activeTab === "users" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            [USER_OPERATIONS]
          </button>
          <button 
            onClick={() => setActiveTab("logs")}
            className={`px-4 py-2 font-bold uppercase tracking-wider transition-colors border-b-2 ${activeTab === "logs" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            [FORENSIC_TELEMETRY]
          </button>
        </div>

        {activeTab === "users" ? <UserManagement /> : <ForensicLogs />}
      </main>
    </div>
  );
}

function AdminStatsStrip() {
  const { data: stats } = useGetAdminStats();
  if (!stats) return null;

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div className="p-4 border border-border bg-card flex flex-col gap-2">
        <div className="text-xs text-muted-foreground uppercase tracking-wider">TOTAL_OPERATIVES</div>
        <div className="text-3xl font-bold">{stats.totalUsers}</div>
      </div>
      <div className="p-4 border border-primary bg-primary/5 flex flex-col gap-2">
        <div className="text-xs text-primary uppercase tracking-wider font-bold">PENDING_CLEARANCE</div>
        <div className="text-3xl font-bold text-primary">{stats.pendingUsers}</div>
      </div>
      <div className="p-4 border border-border bg-card flex flex-col gap-2">
        <div className="text-xs text-muted-foreground uppercase tracking-wider">TOTAL_EXECUTIONS</div>
        <div className="text-3xl font-bold">{stats.totalCommands}</div>
      </div>
      <div className="p-4 border border-border bg-card flex flex-col gap-2">
        <div className="text-xs text-muted-foreground uppercase tracking-wider">EXECUTIONS_TODAY</div>
        <div className="text-3xl font-bold">{stats.commandsToday}</div>
      </div>
    </div>
  );
}

function UserManagement() {
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  
  const { data: users, isLoading } = useListUsers(
    statusFilter === "all" ? {} : { status: statusFilter }
  );

  const queryClient = useQueryClient();
  const approveUser = useApproveUser();
  const rejectUser = useRejectUser();

  const handleApprove = (id: number) => {
    approveUser.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      }
    });
  };

  const handleReject = (id: number) => {
    rejectUser.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4 border border-border bg-card p-2 w-fit">
        <span className="text-xs text-muted-foreground uppercase tracking-widest pl-2 font-bold">FILTER_STATUS:</span>
        <select 
          className="bg-input text-foreground border border-border px-3 py-1 text-xs uppercase tracking-wider outline-none focus:border-primary"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
        >
          <option value="all">ALL</option>
          <option value="pending">PENDING</option>
          <option value="approved">APPROVED</option>
          <option value="rejected">REJECTED</option>
        </select>
      </div>

      <div className="border border-border bg-card overflow-x-auto">
        <table className="w-full text-left text-xs uppercase tracking-wider">
          <thead>
            <tr className="border-b border-border bg-secondary/50 text-muted-foreground">
              <th className="p-4 font-normal">OPERATIVE</th>
              <th className="p-4 font-normal">EMAIL</th>
              <th className="p-4 font-normal">STATUS</th>
              <th className="p-4 font-normal">AGREEMENT</th>
              <th className="p-4 font-normal">REGISTERED</th>
              <th className="p-4 font-normal text-right">ACTIONS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground font-bold">FETCHING_DATABANKS...</td></tr>
            ) : users && users.length > 0 ? (
              users.map(u => (
                <tr key={u.id} className="hover:bg-secondary/30 transition-colors">
                  <td className="p-4 text-foreground font-bold">{u.username} <span className="text-muted-foreground font-normal ml-2">[{u.role}]</span></td>
                  <td className="p-4 text-muted-foreground">{u.email}</td>
                  <td className="p-4">
                    <span className={`px-2 py-0.5 border ${
                      u.status === 'pending' ? 'bg-primary/10 text-primary border-primary/30 font-bold' : 
                      u.status === 'approved' ? 'bg-foreground text-background border-foreground font-bold' : 
                      'bg-destructive/10 text-destructive border-destructive/30 font-bold'
                    }`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="p-4 text-muted-foreground">
                    {u.contractAccepted ? 'ACCEPTED' : 'PENDING'}
                  </td>
                  <td className="p-4 text-muted-foreground">
                    {format(new Date(u.createdAt), "yyyy-MM-dd HH:mm")}
                  </td>
                  <td className="p-4 text-right">
                    {u.status === 'pending' && (
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => handleApprove(u.id)}
                          disabled={approveUser.isPending}
                          className="px-2 py-1 bg-secondary text-primary border border-transparent hover:border-primary transition-all font-bold"
                        >
                          [APPROVE]
                        </button>
                        <button 
                          onClick={() => handleReject(u.id)}
                          disabled={rejectUser.isPending}
                          className="px-2 py-1 bg-secondary text-destructive border border-transparent hover:border-destructive transition-all font-bold"
                        >
                          [REJECT]
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground font-bold">NO_RECORDS_FOUND</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ForensicLogs() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 500);
    return () => clearTimeout(t);
  }, [search]);

  const { data: logs, isLoading } = useListAllLogs(
    debouncedSearch ? { search: debouncedSearch } : {}
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4 border border-border bg-card p-2">
        <span className="text-xs text-muted-foreground uppercase tracking-widest pl-2 font-bold">SEARCH_QUERY:</span>
        <input 
          type="text" 
          placeholder="..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-transparent border-b border-border outline-none flex-1 text-sm font-mono text-foreground placeholder:text-muted-foreground h-8 focus:border-primary transition-colors"
        />
      </div>

      <div className="border border-border bg-card overflow-hidden flex flex-col h-[600px]">
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-left text-xs uppercase tracking-wider whitespace-nowrap">
            <thead className="sticky top-0 bg-secondary/90 backdrop-blur-sm border-b border-border z-10 text-muted-foreground">
              <tr>
                <th className="p-4 font-normal w-48">TIMESTAMP</th>
                <th className="p-4 font-normal w-40">OPERATIVE</th>
                <th className="p-4 font-normal w-40">IP_ADDR</th>
                <th className="p-4 font-normal max-w-md">COMMAND</th>
                <th className="p-4 font-normal max-w-sm truncate">OUTPUT_PREVIEW</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground font-bold">RETRIEVING_TELEMETRY...</td></tr>
              ) : logs && logs.length > 0 ? (
                logs.map(log => (
                  <tr key={log.id} className="hover:bg-secondary/30 transition-colors">
                    <td className="p-4 text-muted-foreground">
                      {format(new Date(log.createdAt), "yyyy-MM-dd HH:mm:ss.SSS")}
                    </td>
                    <td className="p-4 text-foreground font-bold">{log.username}</td>
                    <td className="p-4 text-muted-foreground">{log.ipAddress}</td>
                    <td className="p-4">
                      <div className="text-primary bg-primary/5 px-2 py-1 border-l-2 border-primary inline-block font-bold">
                        $ {log.command}
                      </div>
                    </td>
                    <td className="p-4 text-muted-foreground max-w-sm truncate normal-case">
                      {log.output.replace(/\n/g, '\\n')}
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={5} className="p-8 text-center text-muted-foreground font-bold">NO_TELEMETRY_RECORDS_MATCH_PARAMETERS</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
