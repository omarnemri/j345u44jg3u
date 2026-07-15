import { Router, type IRouter } from "express";
import { ExecuteCommandBody, ExecuteCommandResponse } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { executeAndLogCommand } from "../lib/executeCommand";

const router: IRouter = Router();

router.use(requireAuth);

router.post("/terminal/execute", async (req, res): Promise<void> => {
  const user = req.appUser!;

  if (user.status !== "approved") {
    res.status(403).json({ error: "Account is not approved" });
    return;
  }
  if (!user.contractAccepted) {
    res.status(403).json({ error: "Legal contract not yet accepted" });
    return;
  }

  const parsed = ExecuteCommandBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const ipAddress = req.ip ?? "unknown";
  const { output, createdAt } = await executeAndLogCommand(
    user,
    parsed.data.command,
    ipAddress,
  );

  res.json(ExecuteCommandResponse.parse({ output, createdAt }));
});

export default router;
