/**
 * Discord rich-presence routes — mounted at /api/discord.
 *
 *   GET  /status
 *   POST /connect     { token, clientId? }
 *                     -> status plus ownerKey
 *   POST /activity    { title, artist, album?, artwork?, startedAt?, paused? }
 *   DELETE /activity  clear what is shown
 *   POST /disconnect
 *
 * The browser that connected sends its owner key as `Authorization: Bearer`.
 * Without it, status is empty and activity and disconnect are refused.
 * Tokens are held in memory by the service and are never echoed or logged.
 */

import { Router, type Request, type Response } from 'express';
import {
  DiscordAccessError,
  clearActivity,
  connect,
  disconnect,
  getStatus,
  setActivity,
} from '../services/discord.js';

const router = Router();

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Discord request failed.';
}

function ownerKeyOf(req: Request): string | undefined {
  return /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
}

function sendActivityError(res: Response, error: unknown): void {
  const message = messageOf(error);
  const status =
    error instanceof DiscordAccessError
      ? error.status
      : /not connected/i.test(message)
        ? 409
        : 400;
  res.status(status).json({ error: message });
}

router.get('/status', (req: Request, res: Response): void => {
  res.json(getStatus(ownerKeyOf(req)));
});

router.post('/connect', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as { token?: unknown; clientId?: unknown };
  const token = typeof body.token === 'string' ? body.token : '';
  const clientId = typeof body.clientId === 'string' ? body.clientId : undefined;

  if (!token.trim()) {
    res.status(400).json({ error: 'Paste a Discord user token.' });
    return;
  }

  try {
    const result = await connect(token, clientId, ownerKeyOf(req));
    // The browser left before it got its key, so nobody could stop this connection.
    if (res.destroyed) disconnect(result.ownerKey);
    else res.json(result);
  } catch (error) {
    const message = messageOf(error);
    const status =
      error instanceof DiscordAccessError
        ? error.status
        : /token|auth|4004|4014/i.test(message)
          ? 401
          : 502;
    res.status(status).json({ error: message });
  }
});

router.post('/activity', (req: Request, res: Response): void => {
  const body = (req.body ?? {}) as {
    title?: unknown;
    artist?: unknown;
    album?: unknown;
    artwork?: unknown;
    startedAt?: unknown;
    paused?: unknown;
  };

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Activity title is required.' });
    return;
  }

  try {
    const status = setActivity(
      {
        title,
        artist: typeof body.artist === 'string' ? body.artist : '',
        album: typeof body.album === 'string' ? body.album : undefined,
        artwork: typeof body.artwork === 'string' ? body.artwork : undefined,
        startedAt:
          typeof body.startedAt === 'number' && Number.isFinite(body.startedAt)
            ? body.startedAt
            : undefined,
        paused: body.paused === true,
      },
      ownerKeyOf(req)
    );
    res.json(status);
  } catch (error) {
    sendActivityError(res, error);
  }
});

router.delete('/activity', (req: Request, res: Response): void => {
  try {
    res.json(clearActivity(ownerKeyOf(req)));
  } catch (error) {
    sendActivityError(res, error);
  }
});

router.post('/disconnect', (req: Request, res: Response): void => {
  try {
    res.json(disconnect(ownerKeyOf(req)));
  } catch (error) {
    sendActivityError(res, error);
  }
});

export default router;
