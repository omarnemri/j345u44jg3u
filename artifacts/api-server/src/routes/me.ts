import { Router, type IRouter } from "express";
import { desc, eq, inArray } from "drizzle-orm";
import { db, usersTable, commandLogsTable } from "@workspace/db";
import {
  GetMeResponse,
  AcceptContractResponse,
  GetMyLogsResponse,
  GetMyFollowersResponse,
  GetMyFollowingResponse,
  GetMyMutualsResponse,
  ChangePasswordBody,
  ChangePasswordResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { hashPassword, verifyPassword } from "../lib/auth";
import { buildUserPublic, getMutualUserIds } from "../lib/userProfile";
import { getFollowers, getFollowing } from "../lib/follows";

const router: IRouter = Router();

router.use(requireAuth);

router.get("/me", async (req, res): Promise<void> => {
  res.json(GetMeResponse.parse(req.appUser));
});

router.post("/me/contract-accept", async (req, res): Promise<void> => {
  const [updated] = await db
    .update(usersTable)
    .set({ contractAccepted: true, contractAcceptedAt: new Date() })
    .where(eq(usersTable.id, req.appUser!.id))
    .returning();

  res.json(AcceptContractResponse.parse(updated));
});

router.get("/me/followers", async (req, res): Promise<void> => {
  const viewer = req.appUser!;
  const followers = await getFollowers(viewer.id);
  const results = await Promise.all(followers.map((u) => buildUserPublic(u, viewer.id)));
  res.json(GetMyFollowersResponse.parse(results));
});

router.get("/me/following", async (req, res): Promise<void> => {
  const viewer = req.appUser!;
  const following = await getFollowing(viewer.id);
  const results = await Promise.all(following.map((u) => buildUserPublic(u, viewer.id)));
  res.json(GetMyFollowingResponse.parse(results));
});

router.get("/me/mutuals", async (req, res): Promise<void> => {
  const viewer = req.appUser!;
  const mutualIds = await getMutualUserIds(viewer.id);
  if (mutualIds.length === 0) {
    res.json(GetMyMutualsResponse.parse([]));
    return;
  }

  const rows = await db.select().from(usersTable).where(inArray(usersTable.id, mutualIds));
  const results = await Promise.all(rows.map((u) => buildUserPublic(u, viewer.id)));
  res.json(GetMyMutualsResponse.parse(results));
});

router.post("/me/change-password", async (req, res): Promise<void> => {
  const parsed = ChangePasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const viewer = req.appUser!;
  const valid = await verifyPassword(parsed.data.currentPassword, viewer.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Current password is incorrect" });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, viewer.id));

  res.json(ChangePasswordResponse.parse({ success: true }));
});

router.get("/me/logs", async (req, res): Promise<void> => {
  const logs = await db
    .select()
    .from(commandLogsTable)
    .where(eq(commandLogsTable.userId, req.appUser!.id))
    .orderBy(desc(commandLogsTable.createdAt));

  res.json(GetMyLogsResponse.parse(logs));
});

export default router;
