import { eq } from "drizzle-orm";
import { db, followsTable, usersTable, type User } from "@workspace/db";

export async function getFollowers(userId: number): Promise<User[]> {
  const rows = await db
    .select({ user: usersTable })
    .from(followsTable)
    .innerJoin(usersTable, eq(usersTable.id, followsTable.followerId))
    .where(eq(followsTable.followingId, userId));
  return rows.map((r) => r.user);
}

export async function getFollowing(userId: number): Promise<User[]> {
  const rows = await db
    .select({ user: usersTable })
    .from(followsTable)
    .innerJoin(usersTable, eq(usersTable.id, followsTable.followingId))
    .where(eq(followsTable.followerId, userId));
  return rows.map((r) => r.user);
}
