import type { CellClaim } from "@/server/db/schema";

export type PlayerState = {
  id: string;
  color: string;
  nextNumber: number;
  errors: number;
  correct: number;
  finishedAt: Date | null;
  finishMs: number | null;
};

export type AttemptResult = {
  accepted: boolean;
  message: string;
  expected: number;
  nextNumber: number;
  errors: number;
  correct: number;
  finishMs: number | null;
  finishedAt: Date | null;
  claim?: CellClaim;
};

export const PLAYER_COLORS = ["#1976d2", "#00897b", "#c62828", "#6a1b9a"];

export function generateBoard(size = 5, random = Math.random) {
  const max = size * size;
  const board = Array.from({ length: max }, (_, index) => index + 1);

  for (let index = board.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [board[index], board[swapIndex]] = [board[swapIndex], board[index]];
  }

  return board;
}

export function createRoomCode(random = Math.random) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 5 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
}

export function canStartGame(playerCount: number) {
  return playerCount >= 2 && playerCount <= 4;
}

export function getCellClaim(claims: CellClaim[], value: number) {
  return claims.find((claim) => claim.value === value);
}

export function applyAttempt(params: {
  board: number[];
  claims: CellClaim[];
  player: PlayerState;
  selectedValue: number;
  startedAt: Date;
  now?: Date;
}): AttemptResult {
  const now = params.now ?? new Date();
  const max = params.board.length;
  const expected = params.player.nextNumber;

  if (params.player.finishedAt) {
    return {
      accepted: false,
      message: "Игрок уже завершил последовательность.",
      expected,
      nextNumber: params.player.nextNumber,
      errors: params.player.errors + 1,
      correct: params.player.correct,
      finishMs: params.player.finishMs,
      finishedAt: params.player.finishedAt,
    };
  }

  if (!params.board.includes(params.selectedValue)) {
    return {
      accepted: false,
      message: "Такого числа нет на поле.",
      expected,
      nextNumber: params.player.nextNumber,
      errors: params.player.errors + 1,
      correct: params.player.correct,
      finishMs: null,
      finishedAt: null,
    };
  }

  if (params.selectedValue !== expected) {
    return {
      accepted: false,
      message: `Нужно выбрать ${expected}.`,
      expected,
      nextNumber: params.player.nextNumber,
      errors: params.player.errors + 1,
      correct: params.player.correct,
      finishMs: null,
      finishedAt: null,
    };
  }

  const alreadyClaimed = getCellClaim(params.claims, params.selectedValue);
  const nextNumber = Math.min(expected + 1, max + 1);
  const correct = params.player.correct + 1;
  const hasFinished = expected === max;
  const finishMs = hasFinished ? now.getTime() - params.startedAt.getTime() : null;

  return {
    accepted: true,
    message: alreadyClaimed
      ? `Число ${expected} уже забрал другой игрок, последовательность засчитана.`
      : `Число ${expected} засчитано.`,
    expected,
    nextNumber,
    errors: params.player.errors,
    correct,
    finishMs,
    finishedAt: hasFinished ? now : null,
    claim: alreadyClaimed
      ? undefined
      : {
          value: params.selectedValue,
          playerId: params.player.id,
          color: params.player.color,
          at: now.toISOString(),
        },
  };
}

export function rankPlayers<T extends { finishMs: number | null; correct: number; errors: number; createdAt?: Date }>(
  players: T[],
) {
  return [...players].sort((a, b) => {
    if (a.finishMs !== null && b.finishMs !== null) return a.finishMs - b.finishMs;
    if (a.finishMs !== null) return -1;
    if (b.finishMs !== null) return 1;
    if (a.correct !== b.correct) return b.correct - a.correct;
    if (a.errors !== b.errors) return a.errors - b.errors;
    return (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0);
  });
}

export function botDelayMs(random = Math.random) {
  return 700 + Math.floor(random() * 1900);
}

export function botShouldErr(random = Math.random) {
  return random() < 0.18;
}
