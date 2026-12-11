import { createRemoteJWKSet, jwtVerify } from 'jose';
import { HttpError } from './http.js';

export const REQUIRED_SCOPE = 'access_as_user';

const unauthorized = (message) => new HttpError(401, message, { 'www-authenticate': 'Bearer' });

/**
 * Validates Microsoft Entra ID v2 access tokens issued for this API:
 * signature (tenant JWKS), issuer, audience (the app's client id), expiry,
 * and the access_as_user scope. Returns the caller's identity.
 * `jwks` can be injected for tests; by default the tenant's keys are fetched and cached.
 */
export function createAuthenticator({ tenantId, clientId, jwks }) {
  if (!tenantId || !clientId) {
    throw new Error('ENTRA_TENANT_ID and ENTRA_CLIENT_ID must be set');
  }

  const keySet =
    jwks ?? createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;

  return async function authenticate(authorizationHeader) {
    const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader ?? '');
    if (!match) throw unauthorized('Missing bearer token');

    let payload;
    try {
      ({ payload } = await jwtVerify(match[1], keySet, {
        issuer,
        audience: clientId,
        algorithms: ['RS256'],
        clockTolerance: 60,
      }));
    } catch (err) {
      console.warn(JSON.stringify({ msg: 'token rejected', reason: err.code ?? err.message }));
      throw unauthorized('Invalid or expired token');
    }

    const scopes = typeof payload.scp === 'string' ? payload.scp.split(' ') : [];
    if (!scopes.includes(REQUIRED_SCOPE)) {
      throw new HttpError(403, `Token lacks the ${REQUIRED_SCOPE} scope`);
    }
    if (typeof payload.oid !== 'string') throw unauthorized('Token has no oid claim');

    return {
      userId: payload.oid,
      name: payload.name ?? null,
      username: payload.preferred_username ?? null,
    };
  };
}

let defaultAuthenticator;

/** Authenticator configured from the Lambda environment, created on first use. */
export function authenticateRequest(authorizationHeader) {
  defaultAuthenticator ??= createAuthenticator({
    tenantId: process.env.ENTRA_TENANT_ID,
    clientId: process.env.ENTRA_CLIENT_ID,
  });
  return defaultAuthenticator(authorizationHeader);
}
