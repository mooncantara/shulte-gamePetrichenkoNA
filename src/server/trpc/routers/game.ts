import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNotNull, lt, ne, notExists, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { attempts, games, players, type CellClaim, user } from "@/server/db/schema";
import {
  PLAYER_COLORS,
  applyAttempt,
  botDelayMs,
  botShouldErr,
  canStartGame,
  createRoomCode,
  generateBoard,
  rankPlayers,
} from "@/server/game/rules";
import { publishGameUpdate, publishLobbyUpdate } from "@/server/realtime/events";
import { protectedProcedure, publicProcedure, router } from "../init";

const gameIdInput = z.object({ gameId: z.string().min(1) });
const INACTIVE_LOBBY_MS = 60 * 1000;

function publicGame(game: typeof games.$inferSelect, roomPlayers: (typeof players.$inferSelect)[]) {
  const humans = roomPlayers.filter((player) => player.kind === "human");

  return {
    ...game,
    players: rankPlayers(roomPlayers),
    humanCount: humans.length,
    lobbyMembers: humans.map((player) => ({
      id: player.id,
      displayName: player.displayName,
      avatarUrl: player.avatarUrl,
      color: player.color,
    })),
    maxNumber: game.size * game.size,
  };
}

async function getGameOrThrow(db: typeof import("@/server/db").db, gameId: string) {
  const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
  if (!game) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Игровая сессия не найдена." });
  }
  return game;
}

async function getHumanPlayerOrThrow(
  db: typeof import("@/server/db").db,
  gameId: string,
  userId: string,
) {
  const [player] = await db
    .select()
    .from(players)
    .where(and(eq(players.gameId, gameId), eq(players.userId, userId)))
    .limit(1);

  if (!player) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Вы не участвуете в этой игре." });
  }

  return player;
}

async function touchGameActivity(db: typeof import("@/server/db").db, gameId: string) {
  await db.update(games).set({ updatedAt: new Date() }).where(eq(games.id, gameId));
}

async function pruneInactiveLobbies(db: typeof import("@/server/db").db) {
  const inactiveBefore = new Date(Date.now() - INACTIVE_LOBBY_MS);
  const withoutHumans = notExists(
    db
      .select({ id: players.id })
      .from(players)
      .where(and(eq(players.gameId, games.id), eq(players.kind, "human"))),
  );

  const removed = await db
    .delete(games)
    .where(
      or(
        withoutHumans,
        and(eq(games.status, "lobby"), lt(games.updatedAt, inactiveBefore)),
        and(inArray(games.status, ["running", "finished"]), lt(games.updatedAt, inactiveBefore)),
      ),
    )
    .returning({ id: games.id });

  if (removed.length > 0) {
    publishLobbyUpdate();
  }
}

async function cleanupLobbyAfterPlayerLeave(
  db: typeof import("@/server/db").db,
  gameId: string,
  leavingUserId: string,
) {
  const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
  if (!game) return;

  const roomPlayers = await db.select().from(players).where(eq(players.gameId, gameId));
  if (roomPlayers.length === 0) {
    await db.delete(games).where(eq(games.id, gameId));
  } else {
    if (game.hostUserId === leavingUserId) {
      const nextHost = roomPlayers.find((player) => player.userId);
      if (nextHost?.userId) {
        await db.update(games).set({ hostUserId: nextHost.userId }).where(eq(games.id, gameId));
      }
    }
    await touchGameActivity(db, gameId);
  }

  publishGameUpdate(gameId);
}

async function leaveOtherLobbies(
  db: typeof import("@/server/db").db,
  userId: string,
  exceptGameId?: string,
) {
  const memberships = await db
    .select({ gameId: players.gameId, hostUserId: games.hostUserId })
    .from(players)
    .innerJoin(games, eq(players.gameId, games.id))
    .where(
      and(
        eq(players.userId, userId),
        eq(players.kind, "human"),
        eq(games.status, "lobby"),
        exceptGameId ? ne(games.id, exceptGameId) : undefined,
      ),
    );

  for (const membership of memberships) {
    await db
      .delete(players)
      .where(and(eq(players.gameId, membership.gameId), eq(players.userId, userId)));
    await cleanupLobbyAfterPlayerLeave(db, membership.gameId, userId);
  }
}

async function addHumanPlayer(
  db: typeof import("@/server/db").db,
  game: typeof games.$inferSelect,
  user: { id: string; name: string; email: string; image?: string | null },
) {
  await leaveOtherLobbies(db, user.id, game.id);

  const roomPlayers = await db.select().from(players).where(eq(players.gameId, game.id));
  const existing = roomPlayers.find((player) => player.userId === user.id);
  if (existing) return { joined: false as const, player: existing };

  const humanCount = roomPlayers.filter((player) => player.kind === "human").length;
  if (humanCount >= 4) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "В комнате уже 4 игрока." });
  }

  const [player] = await db
    .insert(players)
    .values({
      id: nanoid(),
      gameId: game.id,
      userId: user.id,
      displayName: user.name || user.email,
      avatarUrl: user.image ?? null,
      color: PLAYER_COLORS[roomPlayers.length],
    })
    .returning();

  await touchGameActivity(db, game.id);
  publishGameUpdate(game.id);

  return { joined: true as const, player };
}

async function runBotTurn(gameId: string, botId: string) {
  const { db } = await import("@/server/db");
  const delay = botDelayMs();

  setTimeout(async () => {
    try {
      const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
      const [bot] = await db.select().from(players).where(eq(players.id, botId)).limit(1);
      if (!game || !bot || game.status !== "running" || bot.finishedAt || !game.startedAt) return;

      const wrongValue = Math.max(1, Math.min(game.board.length, bot.nextNumber + 1));
      const selectedValue = botShouldErr() ? wrongValue : bot.nextNumber;
      await applyServerAttempt({
        gameId,
        playerId: bot.id,
        selectedValue,
      });

      const [freshGame] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
      const [freshBot] = await db.select().from(players).where(eq(players.id, botId)).limit(1);
      if (freshGame?.status === "running" && freshBot && !freshBot.finishedAt) {
        void runBotTurn(gameId, botId);
      }
    } catch {
      // Bot failures should not interrupt a human match.
    }
  }, delay);
}

async function applyServerAttempt(params: {
  gameId: string;
  playerId: string;
  selectedValue: number;
}) {
  const { db } = await import("@/server/db");

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from games where id = ${params.gameId} for update`);

    const [game] = await tx.select().from(games).where(eq(games.id, params.gameId)).limit(1);
    const [player] = await tx.select().from(players).where(eq(players.id, params.playerId)).limit(1);

    if (!game || !player) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Игра или игрок не найдены." });
    }

    if (game.status !== "running" || !game.startedAt) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Игра еще не запущена." });
    }

    const attempt = applyAttempt({
      board: game.board,
      claims: game.claims,
      player,
      selectedValue: params.selectedValue,
      startedAt: game.startedAt,
    });

    const nextClaims: CellClaim[] = attempt.claim ? [...game.claims, attempt.claim] : game.claims;

    await tx
      .update(players)
      .set({
        nextNumber: attempt.nextNumber,
        errors: attempt.errors,
        correct: attempt.correct,
        finishedAt: attempt.finishedAt,
        finishMs: attempt.finishMs,
      })
      .where(eq(players.id, player.id));

    await tx.insert(attempts).values({
      id: nanoid(),
      gameId: game.id,
      playerId: player.id,
      value: params.selectedValue,
      expected: attempt.expected,
      correct: attempt.accepted,
      message: attempt.message,
      elapsedMs: Date.now() - game.startedAt.getTime(),
    });

    await tx
      .update(games)
      .set({
        claims: nextClaims,
        updatedAt: new Date(),
      })
      .where(eq(games.id, game.id));

    const roomPlayers = await tx.select().from(players).where(eq(players.gameId, game.id));
    if (attempt.finishedAt && roomPlayers.some((roomPlayer) => roomPlayer.finishedAt)) {
      await tx
        .update(games)
        .set({ status: "finished", finishedAt: new Date(), updatedAt: new Date() })
        .where(eq(games.id, game.id));
    }

    return attempt;
  });

  publishGameUpdate(params.gameId);
  return result;
}

export const gameRouter = router({
  listOpen: protectedProcedure.query(async ({ ctx }) => {
    await pruneInactiveLobbies(ctx.db);

    const rows = await ctx.db
      .select()
      .from(games)
      .where(eq(games.status, "lobby"))
      .orderBy(desc(games.updatedAt))
      .limit(10);

    if (rows.length === 0) return [];

    const roomPlayers = await ctx.db
      .select()
      .from(players)
      .where(inArray(players.gameId, rows.map((row) => row.id)));

    return rows.map((game) => publicGame(game, roomPlayers.filter((player) => player.gameId === game.id)));
  }),

  history: protectedProcedure.query(async ({ ctx }) => {
    const ownPlayers = await ctx.db
      .select()
      .from(players)
      .where(eq(players.userId, ctx.user.id))
      .orderBy(desc(players.createdAt))
      .limit(30);

    if (ownPlayers.length === 0) return [];

    const rows = await ctx.db
      .select()
      .from(games)
      .where(inArray(games.id, ownPlayers.map((player) => player.gameId)))
      .orderBy(desc(games.createdAt));

    const allPlayers = await ctx.db
      .select()
      .from(players)
      .where(inArray(players.gameId, rows.map((row) => row.id)));

    return rows.map((game) => publicGame(game, allPlayers.filter((player) => player.gameId === game.id)));
  }),

  leaderboard: publicProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: players.id,
        displayName: players.displayName,
        avatarUrl: players.avatarUrl,
        userName: user.name,
        userImage: user.image,
        finishMs: players.finishMs,
        errors: players.errors,
        kind: players.kind,
        color: players.color,
      })
      .from(players)
      .leftJoin(user, eq(players.userId, user.id))
      .where(isNotNull(players.finishMs))
      .orderBy(players.finishMs, players.errors)
      .limit(20);

    return rows.map((row) => ({
      id: row.id,
      displayName: row.userName ?? row.displayName,
      avatarUrl: row.userImage ?? row.avatarUrl,
      finishMs: row.finishMs,
      errors: row.errors,
      kind: row.kind,
      color: row.color,
    }));
  }),

  get: protectedProcedure.input(gameIdInput).query(async ({ ctx, input }) => {
    await pruneInactiveLobbies(ctx.db);
    const game = await getGameOrThrow(ctx.db, input.gameId);
    const roomPlayers = await ctx.db.select().from(players).where(eq(players.gameId, input.gameId));
    const recentAttempts = await ctx.db
      .select()
      .from(attempts)
      .where(eq(attempts.gameId, input.gameId))
      .orderBy(desc(attempts.createdAt))
      .limit(12);

    return {
      ...publicGame(game, roomPlayers),
      attempts: recentAttempts,
      currentPlayer: roomPlayers.find((player) => player.userId === ctx.user.id) ?? null,
    };
  }),

  create: protectedProcedure
    .input(z.object({ title: z.string().trim().min(2).max(64), size: z.number().int().min(3).max(7).default(5) }))
    .mutation(async ({ ctx, input }) => {
      const id = nanoid();
      const code = createRoomCode();

      await leaveOtherLobbies(ctx.db, ctx.user.id);

      await ctx.db.insert(games).values({
        id,
        code,
        title: input.title,
        board: generateBoard(input.size),
        size: input.size,
        hostUserId: ctx.user.id,
      });

      await ctx.db.insert(players).values({
        id: nanoid(),
        gameId: id,
        userId: ctx.user.id,
        displayName: ctx.user.name || ctx.user.email,
        avatarUrl: ctx.user.image ?? null,
        color: PLAYER_COLORS[0],
      });

      publishGameUpdate(id);

      const [game] = await ctx.db.select().from(games).where(eq(games.id, id)).limit(1);
      const roomPlayers = await ctx.db.select().from(players).where(eq(players.gameId, id));

      if (!game) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Не удалось создать комнату." });
      }

      return {
        id,
        code,
        lobby: publicGame(game, roomPlayers),
      };
    }),

  ensureMember: protectedProcedure.input(gameIdInput).mutation(async ({ ctx, input }) => {
    const game = await getGameOrThrow(ctx.db, input.gameId);
    if (game.status !== "lobby") return { id: game.id, joined: false };

    const result = await addHumanPlayer(ctx.db, game, ctx.user);
    return { id: game.id, joined: result.joined };
  }),

  join: protectedProcedure.input(z.object({ code: z.string().trim().min(3).max(8) })).mutation(async ({ ctx, input }) => {
    const [game] = await ctx.db
      .select()
      .from(games)
      .where(eq(games.code, input.code.toUpperCase()))
      .limit(1);

    if (!game) throw new TRPCError({ code: "NOT_FOUND", message: "Комната с таким кодом не найдена." });
    if (game.status !== "lobby") throw new TRPCError({ code: "BAD_REQUEST", message: "Игра уже запущена." });

    const result = await addHumanPlayer(ctx.db, game, ctx.user);
    return { id: game.id, joined: result.joined };
  }),

  addBot: protectedProcedure.input(gameIdInput).mutation(async ({ ctx, input }) => {
    const game = await getGameOrThrow(ctx.db, input.gameId);
    if (game.hostUserId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Только хост добавляет бота." });
    if (game.status !== "lobby") throw new TRPCError({ code: "BAD_REQUEST", message: "Бота можно добавить только в лобби." });

    const roomPlayers = await ctx.db.select().from(players).where(eq(players.gameId, input.gameId));
    if (roomPlayers.length >= 4) throw new TRPCError({ code: "BAD_REQUEST", message: "В комнате уже 4 участника." });

    await ctx.db.insert(players).values({
      id: nanoid(),
      gameId: input.gameId,
      userId: null,
      displayName: `BOT-${roomPlayers.length}`,
      avatarUrl: "robot",
      color: PLAYER_COLORS[roomPlayers.length],
      kind: "bot",
    });

    await touchGameActivity(ctx.db, input.gameId);
    publishGameUpdate(input.gameId);
  }),

  start: protectedProcedure.input(gameIdInput).mutation(async ({ ctx, input }) => {
    const game = await getGameOrThrow(ctx.db, input.gameId);
    if (game.hostUserId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Запускает только создатель комнаты." });
    if (game.status !== "lobby") throw new TRPCError({ code: "BAD_REQUEST", message: "Эта игра уже началась." });

    const roomPlayers = await ctx.db.select().from(players).where(eq(players.gameId, input.gameId));
    if (!canStartGame(roomPlayers.length)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Нужно от 2 до 4 участников." });
    }

    await ctx.db
      .update(games)
      .set({ status: "running", startedAt: new Date(), updatedAt: new Date() })
      .where(eq(games.id, input.gameId));

    publishGameUpdate(input.gameId);

    for (const bot of roomPlayers.filter((player) => player.kind === "bot")) {
      void runBotTurn(input.gameId, bot.id);
    }
  }),

  attempt: protectedProcedure
    .input(gameIdInput.extend({ value: z.number().int().min(1).max(49) }))
    .mutation(async ({ ctx, input }) => {
      const player = await getHumanPlayerOrThrow(ctx.db, input.gameId, ctx.user.id);
      return applyServerAttempt({
        gameId: input.gameId,
        playerId: player.id,
        selectedValue: input.value,
      });
    }),

  refreshMyProfile: protectedProcedure.input(gameIdInput).mutation(async ({ ctx, input }) => {
    const player = await getHumanPlayerOrThrow(ctx.db, input.gameId, ctx.user.id);

    await ctx.db
      .update(players)
      .set({
        displayName: ctx.user.name || ctx.user.email,
        avatarUrl: ctx.user.image ?? null,
      })
      .where(eq(players.id, player.id));

    publishGameUpdate(input.gameId);
  }),

  leaveLobby: protectedProcedure.input(gameIdInput).mutation(async ({ ctx, input }) => {
    const game = await getGameOrThrow(ctx.db, input.gameId);
    if (game.status !== "lobby") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Выйти можно только из лобби." });
    }

    const player = await getHumanPlayerOrThrow(ctx.db, input.gameId, ctx.user.id);
    await ctx.db.delete(players).where(eq(players.id, player.id));
    await cleanupLobbyAfterPlayerLeave(ctx.db, input.gameId, ctx.user.id);
  }),

  deleteLobby: protectedProcedure.input(gameIdInput).mutation(async ({ ctx, input }) => {
    const game = await getGameOrThrow(ctx.db, input.gameId);
    if (game.hostUserId !== ctx.user.id) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Удалить лобби может только создатель." });
    }
    if (game.status !== "lobby") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Можно удалить только незапущенное лобби." });
    }

    await ctx.db.delete(games).where(eq(games.id, input.gameId));
    publishGameUpdate(input.gameId);
  }),
});
