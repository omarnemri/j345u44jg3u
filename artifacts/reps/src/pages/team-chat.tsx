import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useListMyRooms, useCreateRoom, useGetMyMutuals } from "@workspace/api-client-react";
import PortalShell from "@/components/portal-shell";
import ChatPanel from "@/components/chat-panel";
import { useCurrentUser } from "@/hooks/use-current-user";

function CreateRoomModal({ onClose }: { onClose: () => void }) {
  const [, setLocation] = useLocation();
  const { data: mutuals } = useGetMyMutuals();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const createRoom = useCreateRoom();

  const toggle = (id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = () => {
    if (!name.trim()) return;
    createRoom.mutate(
      { data: { name: name.trim(), memberIds: selected } },
      {
        onSuccess: (room) => {
          onClose();
          setLocation(`/portal/rooms/${room.id}`);
        },
      },
    );
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-40 flex items-center justify-center p-4">
      <div className="bg-card border border-primary/50 max-w-md w-full p-6 flex flex-col gap-4 font-mono">
        <div className="uppercase tracking-widest font-bold text-primary border-b border-border pb-3">
          CREATE_PRIVATE_ROOM
        </div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="ROOM_NAME"
          className="bg-input border border-border px-3 py-2 text-sm outline-none focus:border-primary uppercase tracking-wider"
        />
        <div className="text-xs text-muted-foreground uppercase tracking-widest">
          INVITE_FROM_MUTUAL_FOLLOWS ({selected.length} selected)
        </div>
        <div className="max-h-48 overflow-y-auto border border-border">
          {mutuals && mutuals.length > 0 ? (
            mutuals.map((u) => (
              <button
                key={u.id}
                onClick={() => toggle(u.id)}
                className={`w-full text-left px-3 py-2 text-xs uppercase tracking-wider border-b border-border last:border-b-0 transition-colors ${
                  selected.includes(u.id) ? "bg-primary/10 text-primary font-bold" : "hover:bg-secondary"
                }`}
              >
                {selected.includes(u.id) ? "[x] " : "[ ] "}
                {u.username}
              </button>
            ))
          ) : (
            <div className="px-3 py-4 text-xs text-muted-foreground uppercase text-center">
              No mutual follows yet — follow each other in SEARCH_PROFILES first.
            </div>
          )}
        </div>
        <div className="flex gap-3 justify-end pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-border uppercase text-xs font-bold tracking-widest hover:bg-secondary transition-colors"
          >
            [CANCEL]
          </button>
          <button
            onClick={handleCreate}
            disabled={!name.trim() || createRoom.isPending}
            className="px-4 py-2 bg-primary text-primary-foreground uppercase text-xs font-bold tracking-widest hover:bg-transparent hover:text-primary border border-primary transition-colors disabled:opacity-50"
          >
            {createRoom.isPending ? "CREATING..." : "[CREATE]"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TeamChatPage() {
  const { user } = useCurrentUser();
  const { data: rooms } = useListMyRooms();
  const [showCreate, setShowCreate] = useState(false);

  return (
    <PortalShell>
      {user && (
        <div className="h-full flex flex-col md:flex-row">
          <div className="flex-1 flex flex-col min-h-0">
            <div className="h-10 flex items-center px-4 border-b border-border shrink-0">
              <span className="font-bold tracking-widest uppercase bg-primary text-primary-foreground px-2 py-0.5 text-xs">
                TEAM_CHAT
              </span>
            </div>
            <ChatPanel username={user.username} roomId={null} />
          </div>
          <div className="w-full md:w-72 border-t md:border-t-0 md:border-l border-border flex flex-col shrink-0">
            <div className="px-4 py-2 border-b border-border bg-secondary font-bold uppercase tracking-widest text-xs flex items-center justify-between">
              [PRIVATE_ROOMS]
              <button
                onClick={() => setShowCreate(true)}
                className="text-primary hover:underline normal-case tracking-normal font-bold"
              >
                + New
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {rooms && rooms.length > 0 ? (
                rooms.map((room) => (
                  <Link
                    key={room.id}
                    href={`/portal/rooms/${room.id}`}
                    className="block px-4 py-3 border-b border-border hover:bg-secondary/30 transition-colors"
                  >
                    <div className="text-sm font-bold text-foreground uppercase">{room.name}</div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">
                      {room.memberCount} member{room.memberCount === 1 ? "" : "s"}
                    </div>
                  </Link>
                ))
              ) : (
                <div className="p-4 text-xs text-muted-foreground uppercase text-center">
                  No private rooms yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {showCreate && <CreateRoomModal onClose={() => setShowCreate(false)} />}
    </PortalShell>
  );
}
