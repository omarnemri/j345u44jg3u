import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { parseCookie } from "cookie";
import { and, eq } from "drizzle-orm";
import { type User } from "@workspace/db";
import { db, chatMessagesTable, privateRoomMembersTable } from "@workspace/db";
import { SESSION_COOKIE_NAME, getUserForSession } from "./auth";
import { executeAndStreamCommand, executeAndLogCommand } from "./executeCommand";
import { logger } from "./logger";

/**
 * Socket.IO is mounted at "/api/socket.io/" (not the default "/socket.io/")
 * so Replit's path-based artifact proxy — which routes "/api/*" to this
 * service — forwards the handshake correctly. The frontend socket client
 * must use the same `path`.
 */
const SOCKET_PATH = "/api/socket.io/";

/** Single shared room every approved user co-occupies for the co-op terminal. */
const SHARED_TERMINAL_ROOM = "shared-terminal";
const CHAT_ROOM = "team-chat";

const MAX_CHAT_MESSAGE_LENGTH = 2000;
const MAX_TERMINAL_COMMAND_LENGTH = 500;
const MAX_LIVE_BUFFER_LENGTH = 500;
const ATTACHMENT_TYPES = new Set(["image", "file"]);

declare module "socket.io" {
  interface Socket {
    appUser: User;
  }
}

function participantsIn(io: SocketIOServer, room: string): string[] {
  const usernames = new Set<string>();
  const socketIds = io.sockets.adapter.rooms.get(room);
  if (!socketIds) return [];
  for (const id of socketIds) {
    const s = io.sockets.sockets.get(id);
    if (s?.appUser) usernames.add(s.appUser.username);
  }
  return Array.from(usernames);
}

/** Private room Socket.IO room names, namespaced so they can't collide with the global rooms. */
function terminalRoomName(roomId: number): string {
  return `room:${roomId}:terminal`;
}
function chatRoomName(roomId: number): string {
  return `room:${roomId}:chat`;
}

async function assertMembership(roomId: number, userId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: privateRoomMembersTable.id })
    .from(privateRoomMembersTable)
    .where(and(eq(privateRoomMembersTable.roomId, roomId), eq(privateRoomMembersTable.userId, userId)));
  return !!row;
}

function parseRoomId(payload: unknown): number | null {
  if (typeof payload !== "object" || payload === null || !("roomId" in payload)) return null;
  const raw = (payload as { roomId: unknown }).roomId;
  const num = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function extractIp(socket: Socket): string {
  return (
    (socket.handshake.headers["x-forwarded-for"] as string | undefined)
      ?.split(",")[0]
      ?.trim() ??
    socket.handshake.address ??
    "unknown"
  );
}

export function attachRealtime(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    path: SOCKET_PATH,
    cors: { origin: true, credentials: true },
  });

  // Auth gate: every socket connection must present a valid, approved
  // session cookie — same trust boundary as the REST API.
  io.use(async (socket: Socket, next) => {
    try {
      const rawCookie = socket.handshake.headers.cookie ?? "";
      const parsed = parseCookie(rawCookie);
      const token = parsed[SESSION_COOKIE_NAME];
      if (!token) {
        next(new Error("Unauthorized"));
        return;
      }

      const user = await getUserForSession(token);
      if (!user || user.status !== "approved" || !user.contractAccepted) {
        next(new Error("Unauthorized"));
        return;
      }

      socket.appUser = user;
      next();
    } catch (err) {
      logger.error({ err }, "Socket auth failed");
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const user = socket.appUser;

    // --- Team Chat -----------------------------------------------------
    socket.join(CHAT_ROOM);

    socket.on("chat:message", async (payload: unknown) => {
      const content =
        typeof payload === "object" && payload !== null && "content" in payload
          ? String((payload as { content: unknown }).content ?? "")
          : "";
      const replyToRaw =
        typeof payload === "object" && payload !== null && "replyToId" in payload
          ? (payload as { replyToId: unknown }).replyToId
          : null;
      const replyToId =
        typeof replyToRaw === "number" || typeof replyToRaw === "string"
          ? Number(replyToRaw) || null
          : null;

      // Optional single attachment, previously uploaded to object storage via
      // POST /api/storage/uploads/request-url. We only trust the fields the
      // client provides for *presentation* (name/size/type) — the URL itself
      // was already minted server-side for this authenticated user.
      const attachmentUrlRaw =
        typeof payload === "object" && payload !== null && "attachmentUrl" in payload
          ? (payload as { attachmentUrl: unknown }).attachmentUrl
          : null;
      const attachmentUrl = typeof attachmentUrlRaw === "string" && attachmentUrlRaw.startsWith("/objects/")
        ? attachmentUrlRaw
        : null;
      const attachmentTypeRaw =
        typeof payload === "object" && payload !== null && "attachmentType" in payload
          ? (payload as { attachmentType: unknown }).attachmentType
          : null;
      const attachmentType =
        attachmentUrl && typeof attachmentTypeRaw === "string" && ATTACHMENT_TYPES.has(attachmentTypeRaw)
          ? (attachmentTypeRaw as "image" | "file")
          : null;
      const attachmentNameRaw =
        typeof payload === "object" && payload !== null && "attachmentName" in payload
          ? (payload as { attachmentName: unknown }).attachmentName
          : null;
      const attachmentName =
        attachmentUrl && typeof attachmentNameRaw === "string" ? attachmentNameRaw.slice(0, 255) : null;
      const attachmentSizeRaw =
        typeof payload === "object" && payload !== null && "attachmentSize" in payload
          ? (payload as { attachmentSize: unknown }).attachmentSize
          : null;
      const attachmentSize =
        attachmentUrl && typeof attachmentSizeRaw === "number" && Number.isFinite(attachmentSizeRaw)
          ? Math.max(0, Math.floor(attachmentSizeRaw))
          : null;

      const trimmed = content.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
      if (!trimmed && !attachmentUrl) return;

      const roomId = parseRoomId(payload);
      if (roomId !== null && !(await assertMembership(roomId, user.id))) {
        socket.emit("chat:error", { message: "Not a member of this room" });
        return;
      }

      const [row] = await db
        .insert(chatMessagesTable)
        .values({
          userId: user.id,
          username: user.username,
          content: trimmed,
          roomId,
          replyToId,
          attachmentUrl,
          attachmentType,
          attachmentName,
          attachmentSize,
        })
        .returning();

      io.to(roomId !== null ? chatRoomName(roomId) : CHAT_ROOM).emit("chat:message", row);
    });

    // --- Co-op terminal (global) ------------------------------------------
    socket.on("terminal:join", () => {
      socket.join(SHARED_TERMINAL_ROOM);
      io.to(SHARED_TERMINAL_ROOM).emit(
        "terminal:participants",
        participantsIn(io, SHARED_TERMINAL_ROOM),
      );
    });

    socket.on("terminal:leave", () => {
      socket.leave(SHARED_TERMINAL_ROOM);
      io.to(SHARED_TERMINAL_ROOM).emit(
        "terminal:participants",
        participantsIn(io, SHARED_TERMINAL_ROOM),
      );
    });

    // Live keystroke sync: broadcasts the sender's in-progress (unsubmitted)
    // input buffer to every other operative sharing the terminal, so they
    // see typing/edits happen live. Never persisted or logged — only the
    // final executed command goes through executeAndStreamCommand.
    socket.on("terminal:typing", (payload: unknown) => {
      if (!socket.rooms.has(SHARED_TERMINAL_ROOM)) return;
      const buffer =
        typeof payload === "object" && payload !== null && "buffer" in payload
          ? String((payload as { buffer: unknown }).buffer ?? "")
          : "";
      socket.to(SHARED_TERMINAL_ROOM).emit("terminal:typing", {
        username: user.username,
        buffer: buffer.slice(0, MAX_LIVE_BUFFER_LENGTH),
      });
    });

    socket.on("terminal:command", async (payload: unknown) => {
      if (!socket.rooms.has(SHARED_TERMINAL_ROOM)) return;

      const command =
        typeof payload === "object" && payload !== null && "command" in payload
          ? String((payload as { command: unknown }).command ?? "")
          : "";

      const trimmed = command.trim().slice(0, MAX_TERMINAL_COMMAND_LENGTH);
      if (!trimmed) return;

      const ipAddress = extractIp(socket);

      // Announce to all room members that execution is starting — they will
      // see the header and then receive live output chunks.
      io.to(SHARED_TERMINAL_ROOM).emit("terminal:stream:start", {
        username: user.username,
        command: trimmed,
      });

      const { createdAt } = await executeAndStreamCommand(
        user,
        trimmed,
        ipAddress,
        (chunk) => {
          io.to(SHARED_TERMINAL_ROOM).emit("terminal:stream", {
            username: user.username,
            command: trimmed,
            chunk,
          });
        },
      );

      // Final signal: tells every client to restore their prompt.
      io.to(SHARED_TERMINAL_ROOM).emit("terminal:output", {
        username: user.username,
        command: trimmed,
        output: "",
        streaming: true,
        createdAt,
      });
    });

    // --- Private room: hidden terminal + hidden chat ----------------------
    socket.on("room:join", async (payload: unknown) => {
      const roomId = parseRoomId(payload);
      if (roomId === null || !(await assertMembership(roomId, user.id))) {
        socket.emit("room:error", { message: "Not a member of this room" });
        return;
      }
      socket.join(terminalRoomName(roomId));
      socket.join(chatRoomName(roomId));
      io.to(terminalRoomName(roomId)).emit(
        "room:participants",
        { roomId, participants: participantsIn(io, terminalRoomName(roomId)) },
      );
    });

    socket.on("room:leave", (payload: unknown) => {
      const roomId = parseRoomId(payload);
      if (roomId === null) return;
      socket.leave(terminalRoomName(roomId));
      socket.leave(chatRoomName(roomId));
      io.to(terminalRoomName(roomId)).emit(
        "room:participants",
        { roomId, participants: participantsIn(io, terminalRoomName(roomId)) },
      );
    });

    // Live keystroke sync for private-room terminals — same semantics as
    // the global "terminal:typing" event above, scoped to the room.
    socket.on("room:terminal:typing", (payload: unknown) => {
      const roomId = parseRoomId(payload);
      if (roomId === null || !socket.rooms.has(terminalRoomName(roomId))) return;
      const buffer =
        typeof payload === "object" && payload !== null && "buffer" in payload
          ? String((payload as { buffer: unknown }).buffer ?? "")
          : "";
      socket.to(terminalRoomName(roomId)).emit("room:terminal:typing", {
        roomId,
        username: user.username,
        buffer: buffer.slice(0, MAX_LIVE_BUFFER_LENGTH),
      });
    });

    socket.on("room:terminal:command", async (payload: unknown) => {
      const roomId = parseRoomId(payload);
      if (roomId === null || !socket.rooms.has(terminalRoomName(roomId))) return;
      if (!(await assertMembership(roomId, user.id))) return;

      const command =
        typeof payload === "object" && payload !== null && "command" in payload
          ? String((payload as { command: unknown }).command ?? "")
          : "";

      const trimmed = command.trim().slice(0, MAX_TERMINAL_COMMAND_LENGTH);
      if (!trimmed) return;

      const ipAddress = extractIp(socket);

      io.to(terminalRoomName(roomId)).emit("room:terminal:stream:start", {
        roomId,
        username: user.username,
        command: trimmed,
      });

      const { createdAt } = await executeAndStreamCommand(
        user,
        trimmed,
        ipAddress,
        (chunk) => {
          io.to(terminalRoomName(roomId)).emit("room:terminal:stream", {
            roomId,
            username: user.username,
            command: trimmed,
            chunk,
          });
        },
        roomId,
      );

      io.to(terminalRoomName(roomId)).emit("room:terminal:output", {
        roomId,
        username: user.username,
        command: trimmed,
        output: "",
        streaming: true,
        createdAt,
      });
    });

    // --- Solo terminal (private to this socket only) ----------------------
    // Commands execute and log normally but output streams exclusively back
    // to this socket — no other operative can see or interact with it.
    socket.on("solo:command", async (payload: unknown) => {
      const command =
        typeof payload === "object" && payload !== null && "command" in payload
          ? String((payload as { command: unknown }).command ?? "")
          : "";

      const trimmed = command.trim().slice(0, MAX_TERMINAL_COMMAND_LENGTH);
      if (!trimmed) return;

      const ipAddress = extractIp(socket);

      socket.emit("solo:stream:start", {
        username: user.username,
        command: trimmed,
      });

      const { createdAt } = await executeAndStreamCommand(
        user,
        trimmed,
        ipAddress,
        (chunk) => {
          socket.emit("solo:stream", { chunk });
        },
      );

      socket.emit("solo:output", {
        username: user.username,
        command: trimmed,
        streaming: true,
        createdAt,
      });
    });

    socket.on("disconnect", () => {
      io.to(SHARED_TERMINAL_ROOM).emit(
        "terminal:participants",
        participantsIn(io, SHARED_TERMINAL_ROOM),
      );
    });
  });

  return io;
}
