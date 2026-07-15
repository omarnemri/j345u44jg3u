import { pgTable, serial, text, integer, timestamp, type AnyPgColumn } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { privateRoomsTable } from "./privateRooms";

/**
 * Persisted history for chat messages. `roomId === null` means the message
 * belongs to the global Team Chat; otherwise it belongs to that private
 * room's hidden chat, visible only to its members.
 */
export const chatMessagesTable = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  username: text("username").notNull(),
  content: text("content").notNull(),
  roomId: integer("room_id").references(() => privateRoomsTable.id, { onDelete: "cascade" }),
  replyToId: integer("reply_to_id").references((): AnyPgColumn => chatMessagesTable.id, {
    onDelete: "set null",
  }),
  // Optional single attachment (image or file) uploaded to object storage.
  // `attachmentUrl` stores the normalized object path (e.g. "/objects/uploads/uuid").
  attachmentUrl: text("attachment_url"),
  attachmentType: text("attachment_type", { enum: ["image", "file"] }),
  attachmentName: text("attachment_name"),
  attachmentSize: integer("attachment_size"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type ChatMessage = typeof chatMessagesTable.$inferSelect;
