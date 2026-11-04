import { z } from 'zod';

export const CursorPaginationQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  direction: z.enum(['forward', 'backward']).default('forward'),
  sort_by: z.string().default('created_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export type CursorPaginationQuery = z.infer<typeof CursorPaginationQuerySchema>;

export const PageInfoSchema = z.object({
  has_next_page: z.boolean(),
  has_previous_page: z.boolean(),
  start_cursor: z.string().nullable(),
  end_cursor: z.string().nullable(),
  total_count: z.number().int().nonnegative().optional(),
});

export type PageInfo = z.infer<typeof PageInfoSchema>;

export interface PaginatedResult<T> {
  data: T[];
  page_info: PageInfo;
}
