/**
 * Upstream audio proxying shared by /api/stream and /api/addons/stream.
 */

import { pipeline, Readable } from 'node:stream';
import type { Response as ExpressResponse } from 'express';

const HEADERS_TIMEOUT_MS = 8_000;

/** Fetch with a time limit on the response headers only, so long songs are not cut off. */
export async function fetchAudio(
  url: string,
  headers: Record<string, string>,
  headersTimeoutMs = HEADERS_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error('The audio source took too long to respond.')),
    headersTimeoutMs
  );
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send an upstream body to the client with backpressure. A failure on either
 * side ends only this response, and a client that leaves stops the download.
 */
export function pipeAudio(body: NonNullable<Response['body']>, res: ExpressResponse): void {
  pipeline(Readable.fromWeb(body as never), res, (error) => {
    // Clients leave early all the time (seeking, skipping); that is not a fault.
    if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      console.warn('Audio stream ended early:', error.message);
    }
  });
}
