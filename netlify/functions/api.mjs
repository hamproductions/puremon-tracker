import { clearCache, dispatchUpdate } from '../../scripts/performances/dispatch.mjs';
import { createApi } from '../../server/api.mjs';
import { createAuth } from '../../server/auth.mjs';
import { createDatabase, getPool } from '../../server/db.mjs';
import { toLambdaResponse, toRequest } from '../../server/http.mjs';
import { importSupabaseUsers } from '../../server/supabaseImport.mjs';

let auth;
let api;

export async function handler(event) {
  const database = createDatabase();
  api ??= createApi({
    database,
    auth: () => (auth ??= createAuth({ pool: getPool() })),
    dispatchUpdate,
    beforeLogin: () => importSupabaseUsers(database),
    clearCache,
    readOnly: () => process.env.API_READ_ONLY === 'true'
  });
  return toLambdaResponse(await api(toRequest(event)));
}
