import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const systemMeta = pgTable('system_meta', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
