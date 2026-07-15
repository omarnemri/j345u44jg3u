import { useState } from "react";
import { useLocation } from "wouter";
import {
  useGetRoom,
  useGetMyMutuals,
  useAddRoomMember,
  useRemoveRoomMember,
  getGetRoomQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import PortalShell from "@/components/portal-shell";
import TerminalView from "@/components/terminal-view";
import ChatPanel from "@/components/chat-panel";
import { useCurrentUser } from "@/hooks/use-current-user";

function ManageMembersPanel({ roomId, creatorId }: { roomId: number; creatorId: number }) {
  const { data: room } = useGetRoom(roomId);
  const { data: mutuals } = useGetMyMutuals();
  const queryClient = useQueryClient();
  const addMember = useAddRoomMember();
  const removeMember = useRemoveRoomMember();
  const { user } = useCurrentUser();

  const invalidate = () => queryClient.invalidateQueries({ queryKey: getGetRoomQueryKey(roomId) });

  const memberIds = new Set((room?.members ?? []).map((m) => m.id));
  const candidates = (mutuals ?? []).filter((m) => !memberIds.has(m.id));
  const isCreator = user?.id === creatorId;

  return (
    <div className="border-b border-border p-4 flex flex-col gap-3 bg-secondary/10">
      <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">MEMBERS</div>
      <div className="flex flex-wrap gap-2">
        {room?.members.map((m) => (
          <span
            key={m.id}
            className="flex items-center gap-2 px-2 py-1 border border-border text-xs uppercase tracking-wider"
          >
            {m.isCreator && <span className="text-primary">★</span>}
            {m.username}
            {isCreator && !m.isCreator && (
              <button
                onClick={() => removeMember.mutate({ id: roomId, userId: m.id }, { onSuccess: invalidate })}
                className="text-muted-foreground hover:text-destructive"
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>
      {isCreator && candidates.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
          <span className="text-xs text-muted-foreground uppercase tracking-widest self-center">ADD:</span>
          {candidates.map((c) => (
            <button
              key={c.id}
              onClick={() => addMember.mutate({ id: roomId, data: { userId: c.id } }, { onSuccess: invalidate })}
              className="px-2 py-1 border border-primary/40 text-primary text-xs uppercase tracking-wider hover:bg-primary hover:text-primary-foreground transition-colors"
            >
              + {c.username}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function RoomPage({ params }: { params: { id: string } }) {
  const roomId = Number(params.id);
  const { user } = useCurrentUser();
  const { data: room, isLoading, isError } = useGetRoom(roomId);
  const [, setLocation] = useLocation();
  const [view, setView] = useState<"terminal" | "chat">("terminal");

  return (
    <PortalShell>
      {isLoading && (
        <div className="h-full flex items-center justify-center text-xs uppercase tracking-widest text-muted-foreground">
          LOADING_ROOM...
        </div>
      )}
      {isError && (
        <div className="h-full flex flex-col items-center justify-center gap-4 text-xs uppercase tracking-widest text-destructive">
          ACCESS_DENIED — you are not a member of this room.
          <button
            onClick={() => setLocation("/portal/chat")}
            className="px-4 py-2 border border-border text-foreground hover:bg-secondary uppercase text-xs font-bold tracking-widest"
          >
            [BACK_TO_TEAM_CHAT]
          </button>
        </div>
      )}
      {room && user && (
        <div className="h-full flex flex-col">
          <div className="h-10 flex items-center px-4 border-b border-border shrink-0 gap-4">
            <span className="font-bold tracking-widest uppercase bg-primary text-primary-foreground px-2 py-0.5 text-xs">
              {room.name}
            </span>
            <div className="flex gap-1">
              <button
                onClick={() => setView("terminal")}
                className={`px-2 py-1 text-xs uppercase font-bold tracking-widest border-b-2 ${
                  view === "terminal" ? "border-primary text-primary" : "border-transparent text-muted-foreground"
                }`}
              >
                TERMINAL
              </button>
              <button
                onClick={() => setView("chat")}
                className={`px-2 py-1 text-xs uppercase font-bold tracking-widest border-b-2 ${
                  view === "chat" ? "border-primary text-primary" : "border-transparent text-muted-foreground"
                }`}
              >
                CHAT
              </button>
            </div>
          </div>
          <ManageMembersPanel roomId={roomId} creatorId={room.creatorId} />
          <div className="flex-1 min-h-0">
            {view === "terminal" ? (
              <TerminalView username={user.username} roomId={roomId} />
            ) : (
              <ChatPanel username={user.username} roomId={roomId} />
            )}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
