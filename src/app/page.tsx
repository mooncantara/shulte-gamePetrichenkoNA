"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LogIn,
  LogOut,
  Play,
  Plus,
  Save,
  Settings,
  Trash2,
  Trophy,
  UserRoundPlus,
  UsersRound,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { authClient } from "@/lib/auth-client";
import { refreshOpenLobbies, upsertOpenLobby } from "@/lib/open-lobbies";
import { trpc } from "@/lib/trpc";

type AuthMode = "signin" | "signup";

function formatSignInError(message: string | undefined, code?: string | null) {
  if (code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
    return "Этот email уже занят.";
  }

  if (code === "INVALID_EMAIL_OR_PASSWORD" || code === "INVALID_PASSWORD" || code === "INVALID_USER") {
    return "Неверный email или пароль.";
  }

  if (message === "Этот email уже занят." || message === "Это имя уже занято.") {
    return message;
  }

  return message ?? "Не получилось войти.";
}

function formatProfileError(message: string | undefined) {
  if (message === "Этот email уже занят." || message === "Это имя уже занято.") {
    return message;
  }

  return message ?? "Не удалось сохранить профиль.";
}

export default function Home() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const session = authClient.useSession();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [title, setTitle] = useState("Практика 5x5");
  const [size, setSize] = useState(5);
  const [joinCode, setJoinCode] = useState("");
  const [authError, setAuthError] = useState("");

  const openGames = trpc.game.listOpen.useQuery(undefined, {
    enabled: !!session.data,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const history = trpc.game.history.useQuery(undefined, { enabled: !!session.data });
  const leaderboard = trpc.game.leaderboard.useQuery();

  const createGame = trpc.game.create.useMutation({
    onSuccess: async ({ id, lobby }) => {
      upsertOpenLobby(utils, lobby);
      await refreshOpenLobbies(utils);
      router.push(`/game/${id}`);
    },
  });

  const joinGame = trpc.game.join.useMutation({
    onSuccess: async ({ id }) => {
      await refreshOpenLobbies(utils);
      router.push(`/game/${id}`);
    },
  });

  const deleteLobby = trpc.game.deleteLobby.useMutation({
    onSuccess: () => refreshOpenLobbies(utils),
  });

  useEffect(() => {
    if (!session.data) return;

    const source = new EventSource("/api/games/lobby/events");
    const refresh = () => void refreshOpenLobbies(utils);
    source.addEventListener("lobby-updated", refresh);
    source.addEventListener("connected", refresh);

    return () => source.close();
  }, [session.data, utils]);

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    setAuthError("");

    const result =
      mode === "signup"
        ? await authClient.signUp.email({ email, password, name })
        : await authClient.signIn.email({ email, password });

    if (result.error) {
      setAuthError(formatSignInError(result.error.message, result.error.code));
      return;
    }

    await session.refetch();
    await utils.invalidate();
  }

  async function signOut() {
    await authClient.signOut();
    await session.refetch();
    await utils.invalidate();
  }

  if (session.isPending) {
    return <main className="boot">Загрузка кабинета...</main>;
  }

  return (
    <main className="shell">
      <section className="topbar">
        <div>
          <p className="kicker">Курсовой проект / клиент-серверное приложение</p>
          <h1>Schulte Arena</h1>
        </div>
        {session.data ? (
          <button className="ghostButton" onClick={signOut}>
            <LogOut size={18} />
            Выйти
          </button>
        ) : null}
      </section>

      {!session.data ? (
        <section className="loginGrid">
          <div className="plainIntro">
            <div>
              <h2>Правила игры</h2>
              <p>Игра проходит на одной общей доске, где сервер фиксирует только первый верный клик. Ход считается честным, а в конце подсчитываются время, ошибки и итоговый результат.</p>
              <ul className="introRules">
                <li>Все игроки соревнуются на одной общей таблице.</li>
                <li>Сервер учитывает только первый верный клик.</li>
                <li>Ходы проходят честно: порядок фиксируется автоматически.</li>
                <li>Считаются время, ошибки и итоговый результат.</li>
              </ul>
            </div>
            <div className="noteTape">
              <span>Next.js</span>
              <span>TypeScript</span>
              <span>tRPC</span>
              <span>Postgres</span>
              <span>Drizzle</span>
              <span>Better Auth</span>
            </div>
          </div>

          <form className="authPanel" onSubmit={submitAuth}>
            <div className="tabs">
              <button type="button" className={mode === "signin" ? "active" : ""} onClick={() => setMode("signin")}>
                Вход
              </button>
              <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>
                Регистрация
              </button>
            </div>
            {mode === "signup" ? (
              <label>
                Имя игрока
                <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} />
              </label>
            ) : null}
            <label>
              Email
              <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required />
            </label>
            <label>
              Пароль
              <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required minLength={8} />
            </label>
            {authError ? <p className="formError">{authError}</p> : null}
            <button className="primaryButton" type="submit">
              <LogIn size={18} />
              {mode === "signup" ? "Создать аккаунт" : "Войти в проект"}
            </button>
          </form>
        </section>
      ) : (
        <section className="dashboard">
          <ProfilePanel
            key={session.data.user.id}
            user={session.data.user}
            onSaved={async () => {
              await session.refetch();
              await utils.invalidate();
            }}
          />

          <div className="workbench">
            <div className="panelHeader">
              <div>
                <p className="kicker">Комната</p>
                <h2>Новая партия</h2>
              </div>
              <UsersRound size={24} />
            </div>
            <label>
              Название
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label>
              Размер поля
              <select value={size} onChange={(event) => setSize(Number(event.target.value))}>
                <option value={3}>3 x 3</option>
                <option value={4}>4 x 4</option>
                <option value={5}>5 x 5</option>
                <option value={6}>6 x 6</option>
                <option value={7}>7 x 7</option>
              </select>
            </label>
            <button className="primaryButton" onClick={() => createGame.mutate({ title, size })} disabled={createGame.isPending}>
              <Plus size={18} />
              Создать комнату
            </button>

            <div className="joinLine">
              <input placeholder="Код комнаты" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} />
              <button className="squareButton" onClick={() => joinGame.mutate({ code: joinCode })} aria-label="Подключиться">
                <UserRoundPlus size={19} />
              </button>
            </div>
          </div>

          <div className="widePanel">
            <div className="panelHeader">
              <div>
                <p className="kicker">Открытые сессии</p>
                <h2>Открытые лобби</h2>
              </div>
              <Play size={22} />
            </div>
            <div className="roomList">
              {openGames.data?.map((game) => (
                <div key={game.id} className="roomRow roomRowWithActions">
                  <button
                    className="roomMain roomMainStacked"
                    onClick={() => joinGame.mutate({ code: game.code })}
                    disabled={joinGame.isPending}
                  >
                    <div className="roomMainHead">
                      <span>{game.title}</span>
                      <b>{game.code}</b>
                      <small>
                        {game.humanCount}/2 мин.
                      </small>
                    </div>
                    <div className="roomMembers">
                      {game.lobbyMembers.length > 0 ? (
                        game.lobbyMembers.map((member) => (
                          <span key={member.id} className="roomMemberChip" style={{ borderColor: member.color }}>
                            {member.displayName}
                          </span>
                        ))
                      ) : (
                        <span className="muted">Пока никого нет</span>
                      )}
                    </div>
                  </button>
                  {game.hostUserId === session.data?.user.id && game.status === "lobby" ? (
                    <button className="iconDanger" onClick={() => deleteLobby.mutate({ gameId: game.id })} aria-label="Удалить комнату">
                      <Trash2 size={18} />
                    </button>
                  ) : null}
                </div>
              ))}
              {openGames.data?.length === 0 ? <p className="muted">Пока нет открытых комнат.</p> : null}
            </div>
          </div>

          <div className="widePanel">
            <div className="panelHeader">
              <div>
                <p className="kicker">История</p>
                <h2>Мои матчи</h2>
              </div>
            </div>
            <div className="historyList">
              {history.data?.slice(0, 8).map((game) => (
                <button key={game.id} className="historyRow" onClick={() => router.push(`/game/${game.id}`)}>
                  <span>{game.title}</span>
                  <small>{new Date(game.createdAt).toLocaleString("ru-RU")}</small>
                </button>
              ))}
              {history.data?.length === 0 ? <p className="muted">Сыгранные матчи появятся здесь.</p> : null}
            </div>
          </div>

          <div className="workbench">
            <div className="panelHeader">
              <div>
                <p className="kicker">Рейтинг</p>
                <h2>Лучшее время</h2>
              </div>
              <Trophy size={23} />
            </div>
            <ol className="leaderboard">
              {leaderboard.data?.slice(0, 8).map((player) => (
                <li key={player.id}>
                  <div className="leaderboardPlayer">
                    <Avatar name={player.displayName} image={player.avatarUrl} color={player.color} kind={player.kind} size="sm" />
                    <span>{player.displayName}</span>
                  </div>
                  <b>{player.finishMs ? (player.finishMs / 1000).toFixed(2) : "-"} с</b>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </main>
  );
}

function ProfilePanel({
  user,
  onSaved,
}: {
  user: { id: string; name: string; email: string; image?: string | null };
  onSaved: () => Promise<void>;
}) {
  const changeEmail = trpc.user.changeEmail.useMutation();
  const [profileName, setProfileName] = useState(user.name ?? "");
  const [profileEmail, setProfileEmail] = useState(user.email ?? "");
  const [profileImage, setProfileImage] = useState<string | null>(user.image ?? null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [profileMessage, setProfileMessage] = useState("");

  async function chooseAvatar(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setProfileImage(String(reader.result));
    reader.readAsDataURL(file);
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setProfileMessage("");

    const updateUser = await authClient.updateUser({
      name: profileName,
      image: profileImage,
    });

    if (updateUser.error) {
      setProfileMessage(formatProfileError(updateUser.error.message));
      return;
    }

    if (profileEmail && profileEmail !== user.email) {
      try {
        await changeEmail.mutateAsync({ newEmail: profileEmail });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Имя и аватар сохранены, почта не изменилась.";
        setProfileMessage(message);
        await onSaved();
        return;
      }
    }

    if (currentPassword || newPassword) {
      if (newPassword.length < 8) {
        setProfileMessage("Новый пароль должен быть не короче 8 символов.");
        return;
      }

      const changePassword = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      });

      if (changePassword.error) {
        setProfileMessage(changePassword.error.message ?? "Пароль не изменился.");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
    }

    await onSaved();
    setProfileMessage("Профиль обновлен.");
  }

  return (
    <form className="workbench profilePanel" onSubmit={saveProfile}>
      <div className="panelHeader">
        <div>
          <p className="kicker">Профиль</p>
          <h2>{user.name}</h2>
        </div>
        <Settings size={23} />
      </div>

      <div className="profileHead">
        <Avatar name={profileName} image={profileImage} size="lg" />
        <label className="filePick">
          Аватар
          <input type="file" accept="image/*" onChange={(event) => chooseAvatar(event.target.files?.[0])} />
        </label>
      </div>

      <label>
        Имя
        <input value={profileName} onChange={(event) => setProfileName(event.target.value)} required minLength={2} />
      </label>
      <label>
        Почта
        <input value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} type="email" required />
      </label>
      <label>
        Текущий пароль
        <input value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} type="password" />
      </label>
      <label>
        Новый пароль
        <input value={newPassword} onChange={(event) => setNewPassword(event.target.value)} type="password" minLength={8} />
      </label>
      {profileMessage ? <p className="profileMessage">{profileMessage}</p> : null}
      <button className="primaryButton" type="submit" disabled={changeEmail.isPending}>
        <Save size={18} />
        Сохранить профиль
      </button>
    </form>
  );
}
