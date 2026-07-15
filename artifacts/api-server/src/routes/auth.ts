import { Router, type IRouter } from "express";
import { eq, or } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import {
  RegisterBody,
  RegisterResponse,
  LoginBody,
  LoginResponse,
  LogoutResponse,
} from "@workspace/api-zod";
import {
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  setSessionCookie,
  clearSessionCookie,
  SESSION_COOKIE_NAME,
} from "../lib/auth";

const router: IRouter = Router();

const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.toLowerCase().trim();

// Manual-approval registration only. No verification codes/emails are ever
// generated or sent — the account simply lands in the `pending` state until
// an admin approves it from the dashboard.
router.post("/auth/register", async (req, res): Promise<void> => {
  const parsed = RegisterBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { username, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();

  const [existing] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(or(eq(usersTable.email, normalizedEmail), eq(usersTable.username, username)));

  if (existing) {
    res.status(409).json({ error: "An account with that email or username already exists" });
    return;
  }

  const isOwner = !!ADMIN_EMAIL && normalizedEmail === ADMIN_EMAIL;
  const passwordHash = await hashPassword(password);

  const [created] = await db
    .insert(usersTable)
    .values({
      username,
      email: normalizedEmail,
      passwordHash,
      role: isOwner ? "admin" : "user",
      status: isOwner ? "approved" : "pending",
      contractAccepted: false,
    })
    .returning();

  if (!created) {
    res.status(500).json({ error: "Failed to create account" });
    return;
  }

  res.status(201).json(RegisterResponse.parse(created));
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const normalizedEmail = parsed.data.email.toLowerCase().trim();

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, normalizedEmail));

  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  if (user.status !== "approved") {
    // Strictly no login until the Owner approves the account — matches the
    // manual-approval-only flow. No codes, no auto-verification.
    res.status(403).json({ error: "Account not approved", status: user.status });
    return;
  }

  const { token, expiresAt } = await createSession(user.id);
  setSessionCookie(res, token, expiresAt);

  res.json(LoginResponse.parse(user));
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (token) {
    await destroySession(token);
  }
  clearSessionCookie(res);
  res.json(LogoutResponse.parse({ success: true }));
});

export default router;
