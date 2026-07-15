import { and, eq, sql } from "drizzle-orm";
import { db, followsTable, usersTable, type User } from "@workspace/db";

export interface UserPublic {
  id: number;
  username: string;
  role: "user" | "admin";
  createdAt: Date;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  isFollowedBy: boolean;
  isMutual: boolean;
}

/** Builds the minimal public profile shape for `target`, relative to `viewerId`. */
export async function buildUserPublic(
  target: User,
  viewerId: number,
): Promise<UserPublic> {
  const [counts] = await db
    .select({
      followers: sql<number>`(select count(*) from ${followsTable} where ${followsTable.followingId} = ${target.id})`,
      following: sql<number>`(select count(*) from ${followsTable} where ${followsTable.followerId} = ${target.id})`,
    })
    .from(usersTable)
    .where(eq(usersTable.id, target.id));

  const [followingRow] = await db
    .select({ id: followsTable.id })
    .from(followsTable)
    .where(and(eq(followsTable.followerId, viewerId), eq(followsTable.followingId, target.id)));

  const [followedByRow] = await db
    .select({ id: followsTable.id })
    .from(followsTable)
    .where(and(eq(followsTable.followerId, target.id), eq(followsTable.followingId, viewerId)));

  const isFollowing = !!followingRow;
  const isFollowedBy = !!followedByRow;

  return {
    id: target.id,
    username: target.username,
    role: target.role,
    createdAt: target.createdAt,
    followersCount: Number(counts?.followers ?? 0),
    followingCount: Number(counts?.following ?? 0),
    isFollowing,
    isFollowedBy,
    isMutual: isFollowing && isFollowedBy,
  };
}

/** IDs of users who mutually follow `userId` — the trust pool for private rooms. */
export async function getMutualUserIds(userId: number): Promise<number[]> {
  const rows = await db.execute<{ id: number }>(sql`
    select f1.following_id as id
    from ${followsTable} f1
    inner join ${followsTable} f2
      on f2.follower_id = f1.following_id and f2.following_id = f1.follower_id
    where f1.follower_id = ${userId}
  `);
  return rows.rows.map((r) => Number(r.id));
}
