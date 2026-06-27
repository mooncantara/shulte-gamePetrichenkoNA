const channels = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>();
const encoder = new TextEncoder();

export const LOBBY_CHANNEL = "__lobby__";

function publishToChannel(channelId: string, event: string) {
  const subscribers = channels.get(channelId);
  if (!subscribers) return;

  const payload = encoder.encode(`event: ${event}\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`);

  for (const subscriber of subscribers) {
    try {
      subscriber.enqueue(payload);
    } catch {
      subscribers.delete(subscriber);
    }
  }
}

export function subscribe(gameId: string, controller: ReadableStreamDefaultController<Uint8Array>) {
  const subscribers = channels.get(gameId) ?? new Set<ReadableStreamDefaultController<Uint8Array>>();
  subscribers.add(controller);
  channels.set(gameId, subscribers);

  return () => {
    subscribers.delete(controller);
    if (subscribers.size === 0) {
      channels.delete(gameId);
    }
  };
}

export function publishLobbyUpdate(event = "lobby-updated") {
  publishToChannel(LOBBY_CHANNEL, event);
}

export function publishGameUpdate(gameId: string, event = "game-updated") {
  publishToChannel(gameId, event);
  publishLobbyUpdate();
}
