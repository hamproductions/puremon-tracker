import { dispatchUpdate } from '../../scripts/performances/dispatch.mjs';
import { createApi } from '../../server/api.mjs';
import { createAuth } from '../../server/auth.mjs';
import { clearCache } from '../../server/cache.mjs';
import { createDatabase, getPool } from '../../server/db.mjs';
import { toLambdaResponse, toRequest } from '../../server/http.mjs';
import { importSupabaseUsers } from '../../server/supabaseImport.mjs';

let auth;
let api;
let context;

export async function handler(event, invocation) {
  context = invocation;
  const database = createDatabase();
  api ??= createApi({
    database,
    auth: () => (auth ??= createAuth({ pool: getPool() })),
    dispatchUpdate,
    beforeLogin: () => importSupabaseUsers(database),
    clearCache: (tags) => clearCache(tags, context),
    readOnly: () => process.env.API_READ_ONLY === 'true'
  });
  return toLambdaResponse(await api(toRequest(event)));
}
