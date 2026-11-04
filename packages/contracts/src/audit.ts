import { z } from 'zod';
import { CursorPaginationQuerySchema } from './pagination.js';

export const AuditLogQuerySchema = CursorPaginationQuerySchema.extend({
  entity_type: z.string().optional(),
  entity_id: z.string().uuid().optional(),
  actor_id: z.string().uuid().optional(),
  action: z.string().optional(),
});

export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export interface AuditLogItem {
  id: string;
  tenant_id: string;
  actor_id: string | null;
  actor_type: 'user' | 'api_key' | 'system' | 'candidate';
  action: string;
  entity_type: string;
  entity_id: string;
  ip_address: string | null;
  user_agent: string | null;
  diff: {
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
  } | null;
  created_at: string;
}
