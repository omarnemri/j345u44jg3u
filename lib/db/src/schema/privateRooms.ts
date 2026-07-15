import { pgTable, serial, integer, text, timestamp, unique } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** A private, invite-only co-op session: hidden terminal + hidden chat, visible only to its members. */
export const privateRoomsTable = pgTable("private_rooms", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  creatorId: integer("creator_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type PrivateRoom = typeof privateRoomsTable.$inferSelect;

export const privateRoomMembersTable = pgTable(
  "private_room_members",
  {
    id: serial("id").primaryKey(),
    roomId: integer("room_id")
      .notNull()
      .references(() => privateRoomsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [unique("private_room_members_room_user_unique").on(table.roomId, table.userId)],
);

export type PrivateRoomMember = typeof privateRoomMembersTable.$inferSelect;
