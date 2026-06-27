import { gameRouter } from "./routers/game";
import { userRouter } from "./routers/user";
import { router } from "./init";

export const appRouter = router({
  game: gameRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;
