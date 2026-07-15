import { Router, type IRouter } from "express";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, privateRoomsTable, privateRoomMembersTable, usersTable } from "@workspace/db";
import {
  ListMyRoomsResponse,
  CreateRoomBody,
  CreateRoomResponse,
  GetRoomParams,
  GetRoomResponse,
  AddRoomMemberParams,
  AddRoomMemberBody,
  AddRoomMemberResponse,
  RemoveRoomMemberParams,
  RemoveRoomMemberResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { getMutualUserIds } from "../lib/userProfile";

const router: IRouter = Router();

router.use(requireAuth);

async function isMember(roomId: number, userId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: privateRoomMembersTable.id })
    .from(privateRoomMembersTable)
    .where(and(eq(privateRoomMembersTable.roomId, roomId), eq(privateRoomMembersTable.userId, userId)));
  return !!row;
}

async function loadRoomDetail(roomId: number) {
  const [room] = await db.select().from(privateRoomsTable).where(eq(privateRoomsTable.id, roomId));
  if (!room) return null;

  const members = await db
    .select({ id: usersTable.id, username: usersTable.username })
    .from(privateRoomMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, privateRoomMembersTable.userId))
    .where(eq(privateRoomMembersTable.roomId, roomId))
    .orderBy(asc(privateRoomMembersTable.joinedAt));

  return {
    id: room.id,
    name: room.name,
    creatorId: room.creatorId,
    createdAt: room.createdAt,
    members: members.map((m) => ({ ...m, isCreator: m.id === room.creatorId })),
  };
}

router.get("/rooms", async (req, res): Promise<void> => {
  const viewer = req.appUser!;

  const rows = await db
    .select({
      id: privateRoomsTable.id,
      name: privateRoomsTable.name,
      creatorId: privateRoomsTable.creatorId,
      createdAt: privateRoomsTable.createdAt,
      memberCount: sql<number>`(select count(*) from ${privateRoomMembersTable} where ${privateRoomMembersTable.roomId} = ${privateRoomsTable.id})`,
    })
    .from(privateRoomsTable)
    .innerJoin(
      privateRoomMembersTable,
      and(
        eq(privateRoomMembersTable.roomId, privateRoomsTable.id),
        eq(privateRoomMembersTable.userId, viewer.id),
      ),
    );

  res.json(
    ListMyRoomsResponse.parse(rows.map((r) => ({ ...r, memberCount: Number(r.memberCount) }))),
  );
});

router.post("/rooms", async (req, res): Promise<void> => {
  const parsed = CreateRoomBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const viewer = req.appUser!;
  const mutualIds = new Set(await getMutualUserIds(viewer.id));
  const invalid = parsed.data.memberIds.filter((id) => id !== viewer.id && !mutualIds.has(id));
  if (invalid.length > 0) {
    res.status(400).json({ error: "Members must be mutual follows of the creator" });
    return;
  }

  const [room] = await db
    .insert(privateRoomsTable)
    .values({ name: parsed.data.name.trim(), creatorId: viewer.id })
    .returning();

  const memberIds = Array.from(new Set([viewer.id, ...parsed.data.memberIds]));
  await db.insert(privateRoomMembersTable).values(
    memberIds.map((userId) => ({ roomId: room!.id, userId })),
  );

  res.status(201).json(CreateRoomResponse.parse(await loadRoomDetail(room!.id)));
});

router.get("/rooms/:id", async (req, res): Promise<void> => {
  const params = GetRoomParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const viewer = req.appUser!;
  if (!(await isMember(params.data.id, viewer.id))) {
    res.status(403).json({ error: "Not a member of this room" });
    return;
  }

  const detail = await loadRoomDetail(params.data.id);
  if (!detail) {
    res.status(404).json({ error: "Room not found" });
    return;
  }

  res.json(GetRoomResponse.parse(detail));
});

router.post("/rooms/:id/members", async (req, res): Promise<void> => {
  const params = AddRoomMemberParams.safeParse(req.params);
  const body = AddRoomMemberBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: (params.error ?? body.error)?.message });
    return;
  }

  const viewer = req.appUser!;
  const [room] = await db.select().from(privateRoomsTable).where(eq(privateRoomsTable.id, params.data.id));
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  if (room.creatorId !== viewer.id) {
    res.status(403).json({ error: "Only the room creator can add members" });
    return;
  }

  const mutualIds = new Set(await getMutualUserIds(viewer.id));
  if (!mutualIds.has(body.data.userId)) {
    res.status(400).json({ error: "Can only add mutual follows" });
    return;
  }

  await db
    .insert(privateRoomMembersTable)
    .values({ roomId: room.id, userId: body.data.userId })
    .onConflictDoNothing();

  res.json(AddRoomMemberResponse.parse(await loadRoomDetail(room.id)));
});

router.delete("/rooms/:id/members/:userId", async (req, res): Promise<void> => {
  const params = RemoveRoomMemberParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const viewer = req.appUser!;
  const [room] = await db.select().from(privateRoomsTable).where(eq(privateRoomsTable.id, params.data.id));
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }

  const isSelfLeaving = params.data.userId === viewer.id;
  const isCreatorActing = room.creatorId === viewer.id;

  if (!isSelfLeaving && !isCreatorActing) {
    res.status(403).json({ error: "Only the room creator can remove other members" });
    return;
  }
  if (isSelfLeaving && isCreatorActing) {
    res.status(400).json({ error: "The creator cannot leave their own room" });
    return;
  }

  await db
    .delete(privateRoomMembersTable)
    .where(
      and(
        eq(privateRoomMembersTable.roomId, room.id),
        eq(privateRoomMembersTable.userId, params.data.userId),
      ),
    );

  if (isSelfLeaving) {
    res.json(
      RemoveRoomMemberResponse.parse({
        id: room.id,
        name: room.name,
        creatorId: room.creatorId,
        createdAt: room.createdAt,
        members: [],
      }),
    );
    return;
  }

  res.json(RemoveRoomMemberResponse.parse(await loadRoomDetail(room.id)));
});

export default router;
