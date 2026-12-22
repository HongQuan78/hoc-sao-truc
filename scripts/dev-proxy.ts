/**
 * The `/api` proxy of `vite` and `vite preview` (AD-24). The API refuses every
 * non-GET request whose `Origin` is not its `PUBLIC_ORIGIN` (AD-22), and in dev
 * the pages come from Vite's own address instead. So the proxy presents its
 * own origin, and only that one, as `PUBLIC_ORIGIN`: a request from any other
 * site keeps its `Origin` and is still refused.
 */
import type { ClientRequest, IncomingMessage } from 'node:http';
import type { TLSSocket } from 'node:tls';
import type { ProxyOptions } from 'vite';

/** `PUBLIC_ORIGIN` of the compose stack (compose.yaml). */
export const DEFAULT_PUBLIC_ORIGIN = 'https://localhost:8443';

/** The origin this server was reached at, from the connection and the Host header. */
export function ownOrigin(req: Pick<IncomingMessage, 'headers' | 'socket'>): string {
  const authority = req.headers[':authority'];
  const host = typeof authority === 'string' ? authority : (req.headers.host ?? '');
  return `${(req.socket as Partial<TLSSocket>).encrypted ? 'https' : 'http'}://${host}`;
}

/** What `Origin` becomes on the way to the API. */
export function proxiedOrigin(origin: string | undefined, own: string, publicOrigin: string): string | undefined {
  return origin === own ? publicOrigin : origin;
}

export function apiProxy(env: Readonly<Record<string, string | undefined>>): ProxyOptions {
  const publicOrigin = env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN;
  return {
    target: env.API_PROXY_TARGET || 'http://localhost:3000',
    configure: (proxy) => {
      proxy.on('proxyReq', (proxyReq: ClientRequest, req: IncomingMessage) => {
        const origin = proxiedOrigin(req.headers.origin, ownOrigin(req), publicOrigin);
        if (origin !== undefined) proxyReq.setHeader('origin', origin);
        // Like Caddy: the address the proxy saw, never one the client claims.
        proxyReq.setHeader('x-forwarded-for', req.socket.remoteAddress ?? '');
      });
    },
  };
}
