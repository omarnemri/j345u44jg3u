import { Router, type IRouter } from "express";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, usersTable, commandLogsTable } from "@workspace/db";
import {
  ListUsersQueryParams,
  ListUsersResponse,
  ApproveUserParams,
  ApproveUserResponse,
  RejectUserParams,
  RejectUserResponse,
  GetAdminStatsResponse,
  ListAllLogsQueryParams,
  ListAllLogsResponse,
} from "@workspace/api-zod";
import { requireAuth, requireAdmin } from "../middlewares/requireAuth";

const router: IRouter = Router();

// Scoped to "/admin" specifically — this router is mounted at "/" alongside
// sibling routers (terminal, me, etc.), so an unscoped `router.use(...)`
// here would intercept every request that reaches this router in the
// chain, not just admin routes, incorrectly 403'ing non-admin requests
// meant for later routers (e.g. /terminal/execute).
router.use("/admin", requireAuth, requireAdmin);

router.get("/admin/users", async (req, res): Promise<void> => {
  const parsed = ListUsersQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const rows = parsed.data.status
    ? await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.status, parsed.data.status))
        .orderBy(desc(usersTable.createdAt))
    : await db.select().from(usersTable).orderBy(desc(usersTable.createdAt));

  res.json(ListUsersResponse.parse(rows));
});

router.post("/admin/users/:id/approve", async (req, res): Promise<void> => {
  const params = ApproveUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ status: "approved" })
    .where(eq(usersTable.id, params.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json(ApproveUserResponse.parse(updated));
});

router.post("/admin/users/:id/reject", async (req, res): Promise<void> => {
  const params = RejectUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ status: "rejected" })
    .where(eq(usersTable.id, params.data.id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.json(RejectUserResponse.parse(updated));
});

router.get("/admin/stats", async (_req, res): Promise<void> => {
  const [userCounts] = await db
    .select({
      total: sql<number>`count(*)`,
      pending: sql<number>`count(*) filter (where ${usersTable.status} = 'pending')`,
      approved: sql<number>`count(*) filter (where ${usersTable.status} = 'approved')`,
      rejected: sql<number>`count(*) filter (where ${usersTable.status} = 'rejected')`,
    })
    .from(usersTable);

  const [commandCounts] = await db
    .select({
      total: sql<number>`count(*)`,
      today: sql<number>`count(*) filter (where ${commandLogsTable.createdAt} >= date_trunc('day', now()))`,
    })
    .from(commandLogsTable);

  res.json(
    GetAdminStatsResponse.parse({
      totalUsers: Number(userCounts?.total ?? 0),
      pendingUsers: Number(userCounts?.pending ?? 0),
      approvedUsers: Number(userCounts?.approved ?? 0),
      rejectedUsers: Number(userCounts?.rejected ?? 0),
      totalCommands: Number(commandCounts?.total ?? 0),
      commandsToday: Number(commandCounts?.today ?? 0),
    }),
  );
});

router.get("/admin/logs", async (req, res): Promise<void> => {
  const parsed = ListAllLogsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const conditions = [];
  if (parsed.data.userId != null) {
    conditions.push(eq(commandLogsTable.userId, parsed.data.userId));
  }
  if (parsed.data.search) {
    const term = `%${parsed.data.search}%`;
    conditions.push(
      or(
        ilike(commandLogsTable.command, term),
        ilike(commandLogsTable.username, term),
        ilike(commandLogsTable.ipAddress, term),
      ),
    );
  }

  const rows = await db
    .select()
    .from(commandLogsTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(commandLogsTable.createdAt));

  res.json(ListAllLogsResponse.parse(rows));
});

export default router;
