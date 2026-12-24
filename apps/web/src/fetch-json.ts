/** How long the server may be silent before a request is given up. */
const silenceLimit = 15_000;

/** The server has answered, but not with what it should have. */
export class BadAnswer extends Error {
  /** Asking again would get the same answer. */
  readonly final: boolean;

  constructor(message: string, final: boolean) {
    super(message);
    this.final = final;
  }
}

/**
 * Fetch JSON. The limit is on silence (no answer, or a download that stops), not on the whole
 * download: the longest lesson is 1.2 MB compressed, which takes a slow connection well over 15 s.
 */
export async function fetchJson(
  url: string,
  controller: AbortController,
  limit = silenceLimit,
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitForMore = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), limit);
  };
  waitForMore();
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok || !response.body)
      throw new BadAnswer(`status ${response.status}`, response.status < 500);
    waitForMore();
    const watched = response.body.pipeThrough(
      new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, output) {
          waitForMore();
          output.enqueue(chunk);
        },
      }),
    );
    const text = await new Response(watched).text();
    try {
      return JSON.parse(text);
    } catch {
      throw new BadAnswer('no JSON', false);
    }
  } finally {
    clearTimeout(timer);
  }
}
