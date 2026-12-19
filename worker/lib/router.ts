import type { Env } from '../env';

export interface Ctx {
  req: Request;
  env: Env;
  url: URL;
  params: Record<string, string>;
  waitUntil: (p: Promise<unknown>) => void;
}
export type Handler = (c: Ctx) => Promise<Response> | Response;
export type Route = [method: string, path: string, handler: Handler];

interface Compiled {
  method: string;
  re: RegExp;
  keys: string[];
  handler: Handler;
}

/** Percorsi con segmenti `:nome`. Nessuna dipendenza esterna: le rotte sono poche e fisse. */
export function compile(routes: Route[]): Compiled[] {
  return routes.map(([method, path, handler]) => {
    const keys: string[] = [];
    const re = new RegExp(
      '^' +
        path.replace(/:([a-zA-Z]+)/g, (_m, k: string) => {
          keys.push(k);
          return '([^/]+)';
        }) +
        '$',
    );
    return { method, re, keys, handler };
  });
}

export function match(routes: Compiled[], method: string, pathname: string): { handler: Handler; params: Record<string, string> } | 'method' | null {
  let pathMatched = false;
  for (const r of routes) {
    const m = r.re.exec(pathname);
    if (!m) continue;
    pathMatched = true;
    if (r.method !== method) continue;
    const params: Record<string, string> = {};
    try {
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]!)));
    } catch {
      return null;
    }
    return { handler: r.handler, params };
  }
  return pathMatched ? 'method' : null;
}
