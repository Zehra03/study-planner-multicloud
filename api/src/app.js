import { HttpError, errorResponse, parseJsonBody } from './lib/http.js';

/**
 * Builds the API Gateway (payload v2) handler from a route table.
 * Each route: { method, pattern: RegExp, handler, public?: boolean }.
 * Non-public routes run only after `authenticate` accepts the bearer token;
 * they also get the data store from `getStore`.
 */
export function createApiHandler({ routes, authenticate, getStore = () => null }) {
  return async function handler(event) {
    const method = event.requestContext?.http?.method ?? 'GET';
    const path = event.rawPath ?? '/';

    try {
      const match = findRoute(routes, method, path);
      if (!match) throw new HttpError(404, 'Not found');

      const user = match.route.public ? null : await authenticate(event.headers?.authorization);
      const store = match.route.public ? null : getStore();
      const body = method === 'POST' || method === 'PATCH' ? parseJsonBody(event) : {};
      const query = event.queryStringParameters ?? {};

      return await match.route.handler({ event, user, store, body, query, params: match.params });
    } catch (err) {
      if (err instanceof HttpError && err.statusCode < 500) {
        console.warn(JSON.stringify({ method, path, status: err.statusCode, error: err.message }));
      }
      return errorResponse(err);
    }
  };
}

function findRoute(routes, method, path) {
  for (const route of routes) {
    if (route.method !== method) continue;
    const m = route.pattern.exec(path);
    if (m) return { route, params: m.slice(1) };
  }
  return null;
}
