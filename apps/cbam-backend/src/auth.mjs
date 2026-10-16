import { randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose';
import { DomainError, requireFact } from './domain.mjs';

export class Auth {
  constructor({ mode, tenantId, clientId, allowedRoles = {} }) {
    Object.assign(this, { mode, tenantId, clientId, allowedRoles });
    this.localKey = randomBytes(32);
    if (mode === 'azure') {
      requireFact(tenantId && clientId, 'AUTH_CONFIGURATION', 'Entra tenant and application client IDs are required.');
      this.jwks = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
    }
  }
  async session(role, scope) {
    requireFact(this.mode === 'local', 'LOCAL_ONLY', 'Synthetic local sessions are disabled in Azure.', 403);
    requireFact(['operator', 'finance', 'declarant'].includes(role) && ['importer-a', 'importer-b'].includes(scope), 'INVALID_ROLE', 'Unknown synthetic test identity.');
    const roles = role === 'operator' ? [`${scope}.operator`] : [`${scope}.operator`, `${scope}.${role}`];
    return new SignJWT({ roles, oid: `synthetic-${scope}-${role}` }).setProtectedHeader({ alg: 'HS256' })
      .setIssuer('carbon-harbor-local').setAudience('carbon-harbor-local').setExpirationTime('1h').sign(this.localKey);
  }
  async actor(header) {
    requireFact(header?.startsWith('Bearer '), 'UNAUTHENTICATED', 'Sign in before accessing importer data.', 401);
    let payload;
    try {
      ({ payload } = this.mode === 'azure' ? await jwtVerify(header.slice(7), this.jwks, {
        algorithms: ['RS256'], issuer: `https://login.microsoftonline.com/${this.tenantId}/v2.0`, audience: this.clientId,
      }) : await jwtVerify(header.slice(7), this.localKey, { algorithms: ['HS256'], issuer: 'carbon-harbor-local', audience: 'carbon-harbor-local' }));
    } catch (error) {
      if (!error.code?.startsWith('ERR_J')) throw error;
      throw new DomainError('INVALID_TOKEN', 'Token validation failed. Sign in again.', 401);
    }
    if (this.mode === 'azure') requireFact(payload.scp?.split(' ').includes('access_as_user'), 'INVALID_SCOPE', 'A delegated API access scope is required.', 403);
    const roles = this.mode === 'azure' ? this.allowedRoles[payload.oid] : payload.roles;
    requireFact(typeof payload.oid === 'string' && Array.isArray(roles) && roles.length > 0 &&
      roles.every(role => typeof role === 'string'), 'INVALID_PRINCIPAL', 'The principal is not on the importer role allowlist.', 403);
    return { id: payload.oid, roles, kind: this.mode === 'azure' ? 'Entra ID + Terraform application allowlist' : 'Synthetic local test identity' };
  }
}
