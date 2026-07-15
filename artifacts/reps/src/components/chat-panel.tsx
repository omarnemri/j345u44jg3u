import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { format } from "date-fns";
import { useListChatMessages, useSearchUsers, getSearchUsersQueryKey } from "@workspace/api-client-react";
import { useUpload } from "@workspace/object-storage-web";
import { renderWithMentions } from "@/lib/mentions";

interface ChatMessageRow {
  id: number;
  userId: number;
  username: string;
  content: string;
  roomId: number | null;
  replyToId: number | null;
  createdAt: string;
  attachmentUrl: string | null;
  attachmentType: "image" | "file" | null;
  attachmentName: string | null;
  attachmentSize: number | null;
}

interface PendingAttachment {
  objectPath: string;
  type: "image" | "file";
  name: string;
  size: number;
}

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Framed inline image preview / downloadable monochrome file block for a message's attachment. */
function AttachmentBlock({ message }: { message: ChatMessageRow }) {
  if (!message.attachmentUrl) return null;
  const src = `/api/storage${message.attachmentUrl}`;

  if (message.attachmentType === "image") {
    return (
      <a href={src} target="_blank" rel="noreferrer" className="inline-block mt-1">
        <img
          src={src}
          alt={message.attachmentName ?? "attachment"}
          className="max-w-xs max-h-64 border border-border object-cover"
        />
      </a>
    );
  }

  return (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      download={message.attachmentName ?? undefined}
      className="mt-1 flex items-center gap-3 border border-border bg-secondary/20 hover:bg-secondary/40 transition-colors px-3 py-2 max-w-xs"
    >
      <span className="border border-foreground/40 px-1.5 py-1 text-[10px] uppercase tracking-widest font-bold shrink-0">
        FILE
      </span>
      <span className="flex-1 min-w-0">
        <span className="block truncate text-xs font-bold">{message.attachmentName ?? "attachment"}</span>
        {message.attachmentSize !== null && (
          <span className="block text-[10px] text-muted-foreground uppercase">
            {formatFileSize(message.attachmentSize)}
          </span>
        )}
      </span>
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground shrink-0">[download]</span>
    </a>
  );
}

/**
 * Chat surface shared by Team Chat (roomId=null) and private rooms
 * (roomId=<id>). Supports @mention autocomplete + highlighting and
 * reply-threading (click [REPLY] on a message to quote it).
 */
export default function ChatPanel({
  username,
  roomId,
}: {
  username: string;
  roomId: number | null;
}) {
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [input, setInput] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessageRow | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  const { uploadFile, isUploading } = useUpload({
    onSuccess: () => {
      setAttachmentError(null);
    },
    onError: (err) => {
      setAttachmentError(err.message || "Upload failed");
    },
  });

  const handleFile = async (file: File) => {
    setAttachmentError(null);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachmentError(`File too large (max ${formatFileSize(MAX_ATTACHMENT_BYTES)})`);
      return;
    }
    const response = await uploadFile(file);
    if (!response) return;
    setPendingAttachment({
      objectPath: response.objectPath,
      type: file.type.startsWith("image/") ? "image" : "file",
      name: file.name,
      size: file.size,
    });
  };

  const { data: initialMessages } = useListChatMessages(roomId !== null ? { roomId } : undefined);
  const { data: mentionCandidates } = useSearchUsers(
    { q: mentionQuery ?? "" },
    { query: { queryKey: getSearchUsersQueryKey({ q: mentionQuery ?? "" }), enabled: mentionQuery !== null } },
  );

  useEffect(() => {
    setMessages(initialMessages ?? []);
  }, [initialMessages]);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const socket = io({ path: "/api/socket.io/", withCredentials: true });
    socketRef.current = socket;

    if (roomId !== null) {
      socket.emit("room:join", { roomId });
    }

    socket.on("chat:message", (msg: ChatMessageRow) => {
      if ((msg.roomId ?? null) !== roomId) return;
      setMessages((prev) => [...prev, msg]);
    });

    return () => {
      if (roomId !== null) socket.emit("room:leave", { roomId });
      socket.disconnect();
    };
  }, [roomId]);

  const messageById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const handleInputChange = (value: string) => {
    setInput(value);
    const cursor = inputRef.current?.selectionStart ?? value.length;
    const upToCursor = value.slice(0, cursor);
    const match = /@([a-zA-Z0-9_]*)$/.exec(upToCursor);
    setMentionQuery(match ? match[1] : null);
  };

  const applyMention = (name: string) => {
    const cursor = inputRef.current?.selectionStart ?? input.length;
    const before = input.slice(0, cursor).replace(/@([a-zA-Z0-9_]*)$/, `@${name} `);
    const after = input.slice(cursor);
    setInput(before + after);
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed && !pendingAttachment) return;
    socketRef.current?.emit("chat:message", {
      content: trimmed,
      roomId,
      replyToId: replyTo?.id ?? null,
      attachmentUrl: pendingAttachment?.objectPath ?? null,
      attachmentType: pendingAttachment?.type ?? null,
      attachmentName: pendingAttachment?.name ?? null,
      attachmentSize: pendingAttachment?.size ?? null,
    });
    setInput("");
    setReplyTo(null);
    setMentionQuery(null);
    setPendingAttachment(null);
    setAttachmentError(null);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) {
      dragCounterRef.current += 1;
      setIsDragging(true);
    }
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragging(false);
    }
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  return (
    <div
      className="relative flex flex-col h-full min-h-0"
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="absolute inset-0 z-40 border-2 border-dashed border-primary bg-background/90 flex items-center justify-center pointer-events-none">
          <span className="uppercase tracking-widest text-sm font-bold text-primary">
            [ drop file to attach ]
          </span>
        </div>
      )}
      <div ref={containerRef} className="flex-1 overflow-y-auto p-4 space-y-4 font-mono text-sm min-h-0">
        {messages.map((m) => {
          const repliedTo = m.replyToId ? messageById.get(m.replyToId) : null;
          return (
            <div key={m.id} className="flex flex-col gap-1 group">
              {repliedTo && (
                <div className="text-xs text-muted-foreground border-l-2 border-primary/40 pl-2 truncate max-w-md">
                  ↳ [{repliedTo.username}] {repliedTo.content}
                </div>
              )}
              <div className="flex justify-between items-baseline gap-4 text-xs text-muted-foreground">
                <span className={m.username === username ? "text-primary font-bold" : ""}>[{m.username}]</span>
                <div className="flex items-center gap-3">
                  <span>{format(new Date(m.createdAt), "HH:mm")}</span>
                  <button
                    onClick={() => setReplyTo(m)}
                    className="opacity-0 group-hover:opacity-100 uppercase tracking-widest hover:text-primary transition-opacity"
                  >
                    [reply]
                  </button>
                </div>
              </div>
              {m.content && (
                <div className="break-words text-foreground whitespace-pre-wrap">
                  {renderWithMentions(m.content, username)}
                </div>
              )}
              <AttachmentBlock message={m} />
            </div>
          );
        })}
        {messages.length === 0 && (
          <div className="text-xs text-muted-foreground uppercase italic">No transmission history...</div>
        )}
      </div>

      {replyTo && (
        <div className="px-3 py-1.5 border-t border-border bg-secondary/30 flex items-center justify-between text-xs">
          <span className="text-muted-foreground truncate">
            Replying to <span className="text-primary font-bold">[{replyTo.username}]</span>: {replyTo.content}
          </span>
          <button onClick={() => setReplyTo(null)} className="ml-2 text-muted-foreground hover:text-destructive shrink-0">
            [x]
          </button>
        </div>
      )}

      {(pendingAttachment || isUploading || attachmentError) && (
        <div className="px-3 py-1.5 border-t border-border bg-secondary/30 flex items-center justify-between text-xs">
          {isUploading && <span className="text-muted-foreground uppercase tracking-widest">Uploading...</span>}
          {!isUploading && pendingAttachment && (
            <span className="text-muted-foreground truncate">
              <span className="text-primary font-bold uppercase">[attached]</span> {pendingAttachment.name} (
              {formatFileSize(pendingAttachment.size)})
            </span>
          )}
          {!isUploading && attachmentError && (
            <span className="text-destructive uppercase tracking-widest">{attachmentError}</span>
          )}
          {!isUploading && (pendingAttachment || attachmentError) && (
            <button
              onClick={() => {
                setPendingAttachment(null);
                setAttachmentError(null);
              }}
              className="ml-2 text-muted-foreground hover:text-destructive shrink-0"
            >
              [x]
            </button>
          )}
        </div>
      )}

      <div className="relative">
        {mentionQuery !== null && mentionCandidates && mentionCandidates.length > 0 && (
          <div className="absolute bottom-full left-0 right-0 border border-border bg-card max-h-40 overflow-y-auto z-30">
            {mentionCandidates
              .filter((u) => u.username.toLowerCase().startsWith(mentionQuery.toLowerCase()))
              .slice(0, 8)
              .map((u) => (
                <button
                  key={u.id}
                  onClick={() => applyMention(u.username)}
                  className="w-full text-left px-3 py-1.5 text-xs uppercase tracking-wider hover:bg-secondary transition-colors"
                >
                  @{u.username}
                </button>
              ))}
          </div>
        )}
        <form onSubmit={handleSubmit} className="p-2 border-t border-border flex items-center">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            title="Attach a file or image"
            className="px-2 uppercase text-xs font-bold text-muted-foreground hover:text-primary transition-colors disabled:opacity-40"
          >
            [+]
          </button>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder="Transmit message... (@ to mention, or drop a file)"
            className="flex-1 bg-transparent border-none outline-none font-mono text-sm px-2 text-foreground"
          />
          <button
            type="submit"
            className="px-3 uppercase text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground border border-transparent hover:border-primary transition-colors"
          >
            [SEND]
          </button>
        </form>
      </div>
    </div>
  );
}
