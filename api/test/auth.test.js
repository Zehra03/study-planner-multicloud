import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAuthenticator } from '../src/lib/auth.js';

const tenantId = '11111111-1111-1111-1111-111111111111';
const clientId = '22222222-2222-2222-2222-222222222222';
const oid = '33333333-3333-3333-3333-333333333333';
const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;

let privateKey;
let authenticate;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256' };
  authenticate = createAuthenticator({ tenantId, clientId, jwks: createLocalJWKSet({ keys: [jwk] }) });
});

function token(claims = {}, { expiresIn = '1h', audience = clientId, iss = issuer } = {}) {
  return new SignJWT({ scp: 'access_as_user', oid, name: 'Test Student', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(iss)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(privateKey);
}

describe('createAuthenticator', () => {
  it('accepts a valid token and returns the caller', async () => {
    const user = await authenticate(`Bearer ${await token()}`);
    expect(user).toEqual({ userId: oid, name: 'Test Student', username: null });
  });

  it('rejects a missing header with 401', async () => {
    await expect(authenticate(undefined)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a token for another audience', async () => {
    const t = await token({}, { audience: 'some-other-api' });
    await expect(authenticate(`Bearer ${t}`)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a token from another issuer', async () => {
    const t = await token({}, { iss: 'https://login.microsoftonline.com/other-tenant/v2.0' });
    await expect(authenticate(`Bearer ${t}`)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects an expired token', async () => {
    const t = await token({}, { expiresIn: Math.floor(Date.now() / 1000) - 600 });
    await expect(authenticate(`Bearer ${t}`)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a token without the access_as_user scope with 403', async () => {
    const t = await token({ scp: 'User.Read' });
    await expect(authenticate(`Bearer ${t}`)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects a tampered token', async () => {
    const t = await token();
    const [header, payload, signature] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), oid: 'attacker' }))
      .toString('base64url');
    await expect(authenticate(`Bearer ${header}.${forged}.${signature}`)).rejects.toMatchObject({ statusCode: 401 });
  });
});
