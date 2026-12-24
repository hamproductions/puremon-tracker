import { createDatabase } from './db.mjs';

export function loadPerformanceCatalog(database = createDatabase()) {
  return database.asVisitor((db) => db.rpc('get_performance_catalog'));
}
