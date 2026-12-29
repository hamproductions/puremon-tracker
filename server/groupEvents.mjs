import { createDatabase } from './db.mjs';

export const loadRecentGroupEvents = (database = createDatabase()) =>
  database.asVisitor((db) => db.rpc('get_recent_group_events'));

export const loadGroupEvent = (id, database = createDatabase()) =>
  database.asVisitor((db) => db.rpc('get_group_event', { p_id: id }));
