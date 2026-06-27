import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const gameStatusEnum = pgEnum("game_status", [
  "lobby",
  "running",
  "finished",
]);

export const playerKindEnum = pgEnum("player_kind", ["human", "bot"]);

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    nameLowerIdx: uniqueIndex("user_name_lower_idx").on(sql`lower(${table.name})`),
  }),
);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type CellClaim = {
  value: number;
  playerId: string;
  color: string;
  at: string;
};

export const games = pgTable(
  "games",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    board: jsonb("board").$type<number[]>().notNull(),
    size: integer("size").notNull().default(5),
    status: gameStatusEnum("status").notNull().default("lobby"),
    claims: jsonb("claims").$type<CellClaim[]>().notNull().default(sql`'[]'::jsonb`),
    hostUserId: text("host_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    codeIdx: uniqueIndex("games_code_idx").on(table.code),
    statusIdx: index("games_status_idx").on(table.status),
  }),
);

export const players = pgTable(
  "players",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    color: text("color").notNull(),
    kind: playerKindEnum("kind").notNull().default("human"),
    nextNumber: integer("next_number").notNull().default(1),
    errors: integer("errors").notNull().default(0),
    correct: integer("correct").notNull().default(0),
    finishedAt: timestamp("finished_at"),
    finishMs: integer("finish_ms"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    userGameIdx: uniqueIndex("players_game_user_idx").on(table.gameId, table.userId),
    gameIdx: index("players_game_idx").on(table.gameId),
  }),
);

export const attempts = pgTable(
  "attempts",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    value: integer("value").notNull(),
    expected: integer("expected").notNull(),
    correct: boolean("correct").notNull(),
    message: text("message").notNull(),
    elapsedMs: integer("elapsed_ms"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    gameIdx: index("attempts_game_idx").on(table.gameId),
    playerIdx: index("attempts_player_idx").on(table.playerId),
  }),
);

export const gamesRelations = relations(games, ({ many }) => ({
  players: many(players),
  attempts: many(attempts),
}));

export const playersRelations = relations(players, ({ one, many }) => ({
  game: one(games, {
    fields: [players.gameId],
    references: [games.id],
  }),
  user: one(user, {
    fields: [players.userId],
    references: [user.id],
  }),
  attempts: many(attempts),
}));

export const attemptsRelations = relations(attempts, ({ one }) => ({
  game: one(games, {
    fields: [attempts.gameId],
    references: [games.id],
  }),
  player: one(players, {
    fields: [attempts.playerId],
    references: [players.id],
  }),
}));
