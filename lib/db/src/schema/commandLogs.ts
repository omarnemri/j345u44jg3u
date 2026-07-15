import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { privateRoomsTable } from "./privateRooms";

/**
 * Every command run anywhere on the platform is logged here — including
 * commands run inside a private room's hidden terminal (`roomId` set).
 * Forensic/legal logging is a hard platform requirement that overrides
 * room privacy: other room members never see this table, but the Owner's
 * admin dashboard always can.
 */
export const commandLogsTable = pgTable("command_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id),
  username: text("username").notNull(),
  command: text("command").notNull(),
  output: text("output").notNull(),
  ipAddress: text("ip_address").notNull(),
  roomId: integer("room_id").references(() => privateRoomsTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertCommandLogSchema = createInsertSchema(commandLogsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertCommandLog = z.infer<typeof insertCommandLogSchema>;
export type CommandLog = typeof commandLogsTable.$inferSelect;
