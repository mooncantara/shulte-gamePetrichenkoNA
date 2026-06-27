import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/root";
import type { trpc } from "@/lib/trpc";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type OpenLobby = RouterOutputs["game"]["listOpen"][number];

type LobbyUtils = ReturnType<typeof trpc.useUtils>;

export function upsertOpenLobby(utils: LobbyUtils, lobby: OpenLobby) {
  utils.game.listOpen.setData(undefined, (current) => {
    const without = (current ?? []).filter((game) => game.id !== lobby.id);
    return [lobby, ...without].slice(0, 10);
  });
}

export function removeOpenLobby(utils: LobbyUtils, gameId: string) {
  utils.game.listOpen.setData(undefined, (current) => (current ?? []).filter((game) => game.id !== gameId));
}

export async function refreshOpenLobbies(utils: LobbyUtils) {
  await utils.game.listOpen.refetch();
}
