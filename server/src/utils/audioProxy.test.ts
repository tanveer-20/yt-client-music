// @vitest-environment node
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Response as ExpressResponse } from 'express';
import { afterEach, expect, it, vi } from 'vitest';
import { fetchAudio, pipeAudio } from './audioProxy';

const servers: http.Server[] = [];

async function serve(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler).listen(0, '127.0.0.1');
  servers.push(server);
  await new Promise((resolve) => server.once('listening', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const proxyTo = (upstream: string, headersTimeoutMs?: number) =>
  serve(async (_req, res) => {
    const source = await fetchAudio(upstream, {}, headersTimeoutMs);
    pipeAudio(source.body!, res as ExpressResponse);
  });

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

it('lets a song run past the time limit once it has started', async () => {
  const upstream = await serve((_req, res) => {
    res.write('first ');
    setTimeout(() => res.end('last'), 300);
  });
  const proxy = await proxyTo(upstream, 100);

  expect(await (await fetch(proxy)).text()).toBe('first last');
});

it('gives up on a source that never answers', async () => {
  const upstream = await serve(() => {});

  await expect(fetchAudio(upstream, {}, 50)).rejects.toThrow(/too long to respond/);
});

it('ends only the response whose source breaks', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const upstream = await serve((req, res) => {
    res.write('first ');
    setTimeout(() => (req.url === '/bad' ? req.socket.destroy() : res.end('last')), 100);
  });
  const good = await proxyTo(`${upstream}/good`);
  const bad = await proxyTo(`${upstream}/bad`);

  const [ok, broken] = await Promise.allSettled([good, bad].map(async (url) => (await fetch(url)).text()));
  expect(ok).toMatchObject({ status: 'fulfilled', value: 'first last' });
  expect(broken.status).toBe('rejected');
});

it('stops the download when the client leaves', async () => {
  let closed = () => {};
  const upstreamClosed = new Promise<void>((resolve) => (closed = resolve));
  const upstream = await serve((_req, res) => {
    const timer = setInterval(() => res.write('x'.repeat(1000)), 10);
    res.on('close', () => {
      clearInterval(timer);
      closed();
    });
  });
  const proxy = await proxyTo(upstream);
  const controller = new AbortController();
  const response = await fetch(proxy, { signal: controller.signal });
  await response.body!.getReader().read();
  controller.abort();

  await upstreamClosed;
});
