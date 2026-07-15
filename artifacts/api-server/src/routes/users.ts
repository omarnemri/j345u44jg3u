import { Router, type IRouter } from "express";
import { and, desc, eq, ilike, ne } from "drizzle-orm";
import { db, usersTable, followsTable } from "@workspace/db";
import {
  SearchUsersQueryParams,
  SearchUsersResponse,
  GetUserProfileParams,
  GetUserProfileResponse,
  FollowUserParams,
  FollowUserResponse,
  UnfollowUserParams,
  UnfollowUserResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { buildUserPublic } from "../lib/userProfile";

const router: IRouter = Router();

router.use(requireAuth);

router.get("/users/search", async (req, res): Promise<void> => {
  const parsed = SearchUsersQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const viewer = req.appUser!;
  const term = parsed.data.q?.trim();

  const rows = await db
    .select()
    .from(usersTable)
    .where(
      and(
        eq(usersTable.status, "approved"),
        ne(usersTable.id, viewer.id),
        term ? ilike(usersTable.username, `%${term}%`) : undefined,
      ),
    )
    .orderBy(desc(usersTable.createdAt))
    .limit(50);

  const results = await Promise.all(rows.map((row) => buildUserPublic(row, viewer.id)));
  res.json(SearchUsersResponse.parse(results));
});

router.get("/users/:id", async (req, res): Promise<void> => {
  const params = GetUserProfileParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id));
  if (!target) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const profile = await buildUserPublic(target, req.appUser!.id);
  res.json(GetUserProfileResponse.parse(profile));
});

router.post("/users/:id/follow", async (req, res): Promise<void> => {
  const params = FollowUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const viewer = req.appUser!;
  if (params.data.id === viewer.id) {
    res.status(400).json({ error: "You cannot follow yourself" });
    return;
  }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id));
  if (!target || target.status !== "approved") {
    res.status(404).json({ error: "User not found" });
    return;
  }

  await db
    .insert(followsTable)
    .values({ followerId: viewer.id, followingId: target.id })
    .onConflictDoNothing();

  res.json(FollowUserResponse.parse(await buildUserPublic(target, viewer.id)));
});

router.delete("/users/:id/follow", async (req, res): Promise<void> => {
  const params = UnfollowUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const viewer = req.appUser!;
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id));
  if (!target) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  await db
    .delete(followsTable)
    .where(and(eq(followsTable.followerId, viewer.id), eq(followsTable.followingId, target.id)));

  res.json(UnfollowUserResponse.parse(await buildUserPublic(target, viewer.id)));
});

export default router;
