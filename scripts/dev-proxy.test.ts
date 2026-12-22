// @vitest-environment node
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer as createVite, type ViteDevServer } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { apiProxy, DEFAULT_PUBLIC_ORIGIN, proxiedOrigin } from './dev-proxy.ts';

describe('proxiedOrigin', () => {
  const own = 'https://192.168.1.10:5173';
  it('presents the dev server as PUBLIC_ORIGIN, and nobody else', () => {
    expect(proxiedOrigin(own, own, DEFAULT_PUBLIC_ORIGIN)).toBe('https://localhost:8443');
    for (const other of ['https://evil.example', 'http://192.168.1.10:5173', 'null']) expect(proxiedOrigin(other, own, DEFAULT_PUBLIC_ORIGIN)).toBe(other);
    expect(proxiedOrigin(undefined, own, DEFAULT_PUBLIC_ORIGIN)).toBeUndefined();
  });
});

describe('through a running Vite', () => {
  let vite: ViteDevServer | undefined;
  let api: Server | undefined;
  afterEach(async () => {
    await vite?.close();
    api?.close();
  });

  it('rewrites its own Origin only, and overwrites X-Forwarded-For', async () => {
    const seen: { origin?: string; forwarded?: string | string[] }[] = [];
    api = createServer((req, res) => {
      seen.push({ origin: req.headers.origin, forwarded: req.headers['x-forwarded-for'] });
      res.end('{}');
    });
    await new Promise<void>((resolve) => api?.listen(0, '127.0.0.1', resolve));
    const target = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
    vite = await createVite({
      configFile: false,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true },
      server: { host: '127.0.0.1', port: 0, ws: false, watch: null, proxy: { '/api': apiProxy({ API_PROXY_TARGET: target, PUBLIC_ORIGIN: 'https://app.example' }) } },
    });
    await vite.listen();
    const port = (vite.httpServer?.address() as AddressInfo).port;
    const post = (origin: string) =>
      new Promise<void>((resolve, reject) => {
        const req = request({ host: '127.0.0.1', port, path: '/api/x', method: 'POST', headers: { origin, 'x-forwarded-for': '1.2.3.4' } }, (res) => {
          res.resume();
          res.on('end', () => resolve());
        });
        req.on('error', reject);
        req.end();
      });
    await post(`http://127.0.0.1:${port}`);
    await post('https://evil.example');
    expect(seen).toEqual([
      { origin: 'https://app.example', forwarded: '127.0.0.1' },
      { origin: 'https://evil.example', forwarded: '127.0.0.1' },
    ]);
  });
});
