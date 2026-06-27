"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { Bot, ChevronLeft, Copy, DoorOpen, Play, RotateCcw, Trash2 } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { authClient } from "@/lib/auth-client";
import { refreshOpenLobbies } from "@/lib/open-lobbies";
import { trpc } from "@/lib/trpc";

export default function GamePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const gameId = params.id;
  const utils = trpc.useUtils();
  const session = authClient.useSession();
  const game = trpc.game.get.useQuery({ gameId }, { refetchInterval: 4000 });

  const addBot = trpc.game.addBot.useMutation({
    onSuccess: () => utils.game.get.invalidate({ gameId }),
  });
  const start = trpc.game.start.useMutation({
    onSuccess: () => utils.game.get.invalidate({ gameId }),
  });
  const attempt = trpc.game.attempt.useMutation({
    onSuccess: () => utils.game.get.invalidate({ gameId }),
    onError: () => utils.game.get.invalidate({ gameId }),
  });
  const refreshProfile = trpc.game.refreshMyProfile.useMutation({
    onSuccess: () => utils.game.get.invalidate({ gameId }),
  });
  const leaveLobby = trpc.game.leaveLobby.useMutation({
    onSuccess: async () => {
      await refreshOpenLobbies(utils);
      router.push("/");
    },
  });
  const deleteLobby = trpc.game.deleteLobby.useMutation({
    onSuccess: async () => {
      await refreshOpenLobbies(utils);
      router.push("/");
    },
  });
  const ensureMember = trpc.game.ensureMember.useMutation({
    onSuccess: () => {
      void utils.game.get.invalidate({ gameId });
      void refreshOpenLobbies(utils);
    },
  });
  const ensureMemberStarted = useRef(false);

  useEffect(() => {
    const source = new EventSource(`/api/games/${gameId}/events`);
    const invalidate = () => utils.game.get.invalidate({ gameId });
    source.addEventListener("game-updated", invalidate);
    source.addEventListener("connected", invalidate);
    return () => source.close();
  }, [gameId, utils.game.get]);

  useEffect(() => {
    if (!session.data?.user || game.isLoading || !game.data) return;
    if (game.data.status !== "lobby" || game.data.currentPlayer) return;
    if (ensureMemberStarted.current || ensureMember.isPending) return;

    ensureMemberStarted.current = true;
    ensureMember.mutate(
      { gameId },
      {
        onSettled: () => {
          ensureMemberStarted.current = false;
        },
      },
    );
  }, [ensureMember, game.data, game.isLoading, gameId, session.data?.user]);

  useEffect(() => {
    const player = game.data?.currentPlayer;
    const user = session.data?.user;
    if (!player || !user || game.data?.status !== "lobby" || refreshProfile.isPending) return;
    if (player.displayName !== user.name || (player.avatarUrl ?? null) !== (user.image ?? null)) {
      refreshProfile.mutate({ gameId });
    }
  }, [game.data?.currentPlayer, game.data?.status, gameId, refreshProfile, session.data?.user]);

  const claimsByValue = useMemo(() => {
    const map = new Map<number, { playerId: string; color: string }>();
    for (const claim of game.data?.claims ?? []) map.set(claim.value, claim);
    return map;
  }, [game.data?.claims]);

  if (game.isLoading) return <main className="boot">Открываю комнату...</main>;
  if (!game.data) {
    return (
      <main className="boot">
        Комната не найдена. <Link href="/">Вернуться</Link>
      </main>
    );
  }

  const currentPlayer = game.data.currentPlayer;
  const humanCount = game.data.players.filter((player) => player.kind === "human").length;
  const canClick = game.data.status === "running" && currentPlayer && !currentPlayer.finishedAt;
  const winner = game.data.players.find((player) => player.finishedAt);
  const isHost = session.data?.user.id === game.data.hostUserId;

  async function goToDashboard() {
    if (game.data?.status === "lobby" && currentPlayer) {
      await leaveLobby.mutateAsync({ gameId });
      return;
    }

    router.push("/");
  }

  return (
    <main className="gameShell">
      <section className="gameTop">
        <button className="ghostButton" type="button" onClick={() => void goToDashboard()} disabled={leaveLobby.isPending}>
          <ChevronLeft size={18} />
          Кабинет
        </button>
        <div>
          <p className="kicker">Код комнаты: {game.data.code}</p>
          <h1>{game.data.title}</h1>
        </div>
        <button className="ghostButton" onClick={() => navigator.clipboard.writeText(game.data.code)}>
          <Copy size={18} />
          Код
        </button>
      </section>

      <section className="arenaLayout">
        <div className="boardZone">
          <div className="boardMeta">
            <span className={`statusDot ${game.data.status}`}>{game.data.status}</span>
            <span>{game.data.size} x {game.data.size}</span>
            <span>
              {game.data.claims.length}/{game.data.maxNumber} занято
            </span>
          </div>

          {winner ? (
            <div className="winnerStrip">
              Победитель: <b style={{ color: winner.color }}>{winner.displayName}</b>, время{" "}
              {winner.finishMs ? (winner.finishMs / 1000).toFixed(2) : "-"} с
            </div>
          ) : null}

          <div className="schulteBoard" style={{ gridTemplateColumns: `repeat(${game.data.size}, minmax(42px, 1fr))` }}>
            {game.data.board.map((value) => {
              const claim = claimsByValue.get(value);
              const isNext = currentPlayer?.nextNumber === value && canClick;
              return (
                <button
                  key={value}
                  className={isNext ? "cell nextCell" : "cell"}
                  style={claim ? { borderColor: claim.color, background: `${claim.color}22` } : undefined}
                  disabled={!canClick || attempt.isPending}
                  onClick={() => attempt.mutate({ gameId, value })}
                >
                  <span>{value}</span>
                  {claim ? <i style={{ background: claim.color }} /> : null}
                </button>
              );
            })}
          </div>
        </div>

        <aside className="scoreDesk">
          {game.data.status === "lobby" ? (
            <div className="lobbyActions">
              <button className="primaryButton" onClick={() => start.mutate({ gameId })} disabled={start.isPending || humanCount < 2}>
                <Play size={18} />
                Старт
              </button>
              <button className="ghostButton" onClick={() => addBot.mutate({ gameId })} disabled={addBot.isPending || game.data.players.length >= 4}>
                <Bot size={18} />
                Добавить бота
              </button>
              <button className="ghostButton" onClick={() => leaveLobby.mutate({ gameId })} disabled={leaveLobby.isPending}>
                <DoorOpen size={18} />
                Выйти из лобби
              </button>
              {isHost ? (
                <button className="dangerButton" onClick={() => deleteLobby.mutate({ gameId })} disabled={deleteLobby.isPending}>
                  <Trash2 size={18} />
                  Удалить лобби
                </button>
              ) : null}
              <p className="muted">
                Для запуска нужно 2-4 участника. Пустые лобби удаляются через минуту бездействия, хост может удалить комнату вручную.
              </p>
            </div>
          ) : null}

          <div className="panelHeader tight">
            <div>
              <p className="kicker">Табло</p>
              <h2>Игроки</h2>
            </div>
            <RotateCcw size={18} onClick={() => utils.game.get.invalidate({ gameId })} />
          </div>

          <div className="playerStack">
            {game.data.players.map((player, index) => (
              <div key={player.id} className="playerCard">
                <div className="playerTitle">
                  <span className="rank">{index + 1}</span>
                  <Avatar name={player.displayName} image={player.avatarUrl} color={player.color} kind={player.kind} size="sm" />
                  <b style={{ color: player.color }}>{player.displayName}</b>
                  <small>{player.kind === "bot" ? "бот" : "игрок"}</small>
                </div>
                <div className="playerStats">
                  <span>след. {player.nextNumber > game.data.maxNumber ? "финиш" : player.nextNumber}</span>
                  <span>{player.correct} верно</span>
                  <span>{player.errors} ошибок</span>
                  <span>{player.finishMs ? `${(player.finishMs / 1000).toFixed(2)} c` : "в игре"}</span>
                </div>
              </div>
            ))}
          </div>

          {attempt.error ? <p className="formError">{attempt.error.message}</p> : null}

          <div className="eventLog">
            <p className="kicker">Последние попытки</p>
            {game.data.attempts.map((item) => (
              <div key={item.id} className={item.correct ? "logLine ok" : "logLine bad"}>
                <span>{item.value}</span>
                <small>{item.message}</small>
              </div>
            ))}
          </div>
        </aside>
      </section>
    </main>
  );
}
