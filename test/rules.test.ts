import { describe, expect, it } from "vitest";
import { applyAttempt, canStartGame, generateBoard, rankPlayers } from "@/server/game/rules";

describe("Правила игры Шульте", () => {
  it("генерирует квадратное поле с уникальными числами", () => {
    const board = generateBoard(5, () => 0.42);

    expect(board).toHaveLength(25);
    expect(new Set(board).size).toBe(25);
    expect([...board].sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, index) => index + 1));
  });

  it("разрешает старт игры только с 2–4 игроками", () => {
    expect(canStartGame(1)).toBe(false);
    expect(canStartGame(2)).toBe(true);
    expect(canStartGame(4)).toBe(true);
    expect(canStartGame(5)).toBe(false);
  });

  it("фиксирует ошибку, если игрок выбрал неверное число", () => {
    const result = applyAttempt({
      board: [1, 2, 3, 4],
      claims: [],
      selectedValue: 2,
      startedAt: new Date("2026-01-01T00:00:00.000Z"),
      now: new Date("2026-01-01T00:00:01.000Z"),
      player: {
        id: "p1",
        color: "#1976d2",
        nextNumber: 1,
        errors: 0,
        correct: 0,
        finishedAt: null,
        finishMs: null,
      },
    });

    expect(result.accepted).toBe(false);
    expect(result.errors).toBe(1);
    expect(result.nextNumber).toBe(1);
  });

  it("продвигает последовательность, даже если ячейку уже занял другой игрок", () => {
    const result = applyAttempt({
      board: [1, 2, 3, 4],
      claims: [{ value: 1, playerId: "other", color: "#c62828", at: "2026-01-01T00:00:00.000Z" }],
      selectedValue: 1,
      startedAt: new Date("2026-01-01T00:00:00.000Z"),
      now: new Date("2026-01-01T00:00:01.000Z"),
      player: {
        id: "p1",
        color: "#1976d2",
        nextNumber: 1,
        errors: 0,
        correct: 0,
        finishedAt: null,
        finishMs: null,
      },
    });

    expect(result.accepted).toBe(true);
    expect(result.claim).toBeUndefined();
    expect(result.nextNumber).toBe(2);
    expect(result.correct).toBe(1);
  });

  it("завершает игру и ранжирует по времени завершения перед ошибками", () => {
    const result = applyAttempt({
      board: [1],
      claims: [],
      selectedValue: 1,
      startedAt: new Date("2026-01-01T00:00:00.000Z"),
      now: new Date("2026-01-01T00:00:03.250Z"),
      player: {
        id: "p1",
        color: "#1976d2",
        nextNumber: 1,
        errors: 2,
        correct: 0,
        finishedAt: null,
        finishMs: null,
      },
    });

    expect(result.finishedAt).toBeInstanceOf(Date);
    expect(result.finishMs).toBe(3250);

    const ranked = rankPlayers([
      { finishMs: 5000, correct: 25, errors: 0 },
      { finishMs: 3250, correct: 25, errors: 2 },
      { finishMs: null, correct: 24, errors: 0 },
    ]);

    expect(ranked[0].finishMs).toBe(3250);
  });
});
