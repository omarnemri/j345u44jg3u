import { and, desc, eq, isNull } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, chatMessagesTable, privateRoomMembersTable } from "@workspace/db";
import { ListChatMessagesQueryParams, ListChatMessagesResponse } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.use(requireAuth);

router.get("/chat/messages", async (req, res): Promise<void> => {
  const parsed = ListChatMessagesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const roomId = parsed.data.roomId ?? null;

  if (roomId !== null) {
    const [membership] = await db
      .select({ id: privateRoomMembersTable.id })
      .from(privateRoomMembersTable)
      .where(
        and(
          eq(privateRoomMembersTable.roomId, roomId),
          eq(privateRoomMembersTable.userId, req.appUser!.id),
        ),
      );
    if (!membership) {
      res.status(403).json({ error: "Not a member of this room" });
      return;
    }
  }

  const recent = await db
    .select()
    .from(chatMessagesTable)
    .where(roomId !== null ? eq(chatMessagesTable.roomId, roomId) : isNull(chatMessagesTable.roomId))
    .orderBy(desc(chatMessagesTable.createdAt))
    .limit(100);

  // Re-sort oldest-first for display; the query above needed DESC to grab
  // the most recent 100 rows via LIMIT.
  const ordered = recent.sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );

  res.json(ListChatMessagesResponse.parse(ordered));
});

export default router;
