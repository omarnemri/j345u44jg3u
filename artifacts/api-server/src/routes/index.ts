import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import meRouter from "./me";
import adminRouter from "./admin";
import terminalRouter from "./terminal";
import chatRouter from "./chat";
import usersRouter from "./users";
import roomsRouter from "./rooms";
import storageRouter from "./storage";
import aiRouter from "./ai";
import flightsRouter from "./flights";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(meRouter);
router.use(adminRouter);
router.use(terminalRouter);
router.use(chatRouter);
router.use(usersRouter);
router.use(roomsRouter);
router.use(storageRouter);
router.use(aiRouter);
router.use(flightsRouter);

export default router;
