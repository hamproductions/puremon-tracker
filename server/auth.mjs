import { betterAuth } from 'better-auth';

const DAY = 86_400;
const timestamps = { createdAt: 'created_at', updatedAt: 'updated_at' };
const AUTH_PATHS = new Set([
  'POST /sign-in/social',
  'GET /callback/twitter',
  'POST /sign-out',
  'GET /error'
]);

export function createAuth({
  pool,
  baseURL = process.env.BETTER_AUTH_URL,
  secret = process.env.BETTER_AUTH_SECRET,
  clientId = process.env.X_CLIENT_ID,
  clientSecret = process.env.X_CLIENT_SECRET
}) {
  if (!baseURL || !secret || !clientId || !clientSecret)
    throw new Error(
      'BETTER_AUTH_URL, BETTER_AUTH_SECRET, X_CLIENT_ID and X_CLIENT_SECRET are required'
    );
  return betterAuth({
    baseURL,
    basePath: '/api/auth',
    secret,
    database: pool,
    telemetry: { enabled: false },
    onAPIError: { errorURL: '/' },
    socialProviders: {
      twitter: {
        clientId,
        clientSecret,
        disableDefaultScope: true,
        scope: ['users.read', 'tweet.read'],
        mapProfileToUser: (profile) => ({ handle: profile.data.username })
      }
    },
    user: {
      modelName: 'auth_users',
      fields: { emailVerified: 'email_verified', ...timestamps },
      additionalFields: { handle: { type: 'string', required: false } }
    },
    session: {
      modelName: 'auth_sessions',
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
        ...timestamps
      },
      expiresIn: 90 * DAY,
      updateAge: DAY
    },
    account: {
      modelName: 'auth_accounts',
      fields: {
        userId: 'user_id',
        providerId: 'provider_id',
        accountId: 'account_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        ...timestamps
      },
      updateAccountOnSignIn: false,
      accountLinking: { enabled: false }
    },
    verification: {
      modelName: 'auth_verifications',
      fields: { expiresAt: 'expires_at', ...timestamps }
    },
    databaseHooks: {
      account: {
        create: {
          before: async (account) => ({
            data: { ...account, accessToken: null, refreshToken: null, idToken: null }
          })
        }
      }
    },
    advanced: {
      disableOriginCheck: false,
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: ['x-nf-client-connection-ip'] }
    }
  });
}

export function isAuthRequest(method, path) {
  return AUTH_PATHS.has(`${method} ${path.replace(/^\/api\/auth/, '')}`);
}
