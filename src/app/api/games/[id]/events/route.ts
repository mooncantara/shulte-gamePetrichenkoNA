import { subscribe } from "@/server/realtime/events";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const unsubscribe = subscribe(id, controller);
      let keepAlive: ReturnType<typeof setInterval> | undefined;

      const cleanup = () => {
        if (keepAlive !== undefined) {
          clearInterval(keepAlive);
          keepAlive = undefined;
        }
        unsubscribe();
      };

      const onAbort = () => cleanup();
      request.signal.addEventListener("abort", onAbort, { once: true });

      controller.enqueue(encoder.encode(`event: connected\ndata: ${JSON.stringify({ id })}\n\n`));

      keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`event: ping\ndata: ${Date.now()}\n\n`));
        } catch {
          cleanup();
        }
      }, 15000);

      return () => {
        cleanup();
        request.signal.removeEventListener("abort", onAbort);
      };
    },
    cancel() {
      return undefined;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
