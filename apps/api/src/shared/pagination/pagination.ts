import type { Response } from 'express';
import type {
  ApiSuccessResponse,
  CursorPaginatedResponse,
  CursorPaginationQuery,
  PaginatedResponse,
  PaginationQuery,
} from '@canchi/shared';

export function toPrismaSkipTake(query: PaginationQuery): { skip: number; take: number } {
  return {
    skip: (query.page - 1) * query.limit,
    take: query.limit,
  };
}

export function toPrismaCursorArgs(query: CursorPaginationQuery): {
  take: number;
  skip?: number;
  cursor?: { id: string };
} {
  if (query.cursor) {
    return {
      take: query.limit + 1,
      skip: 1,
      cursor: { id: query.cursor },
    };
  }
  return {
    take: query.limit + 1,
  };
}

export function buildPaginatedResponse<T>(
  items: T[],
  total: number,
  query: PaginationQuery,
): PaginatedResponse<T> {
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

  return {
    data: items,
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
      hasNextPage: totalPages > 0 && query.page < totalPages,
      hasPrevPage: query.page > 1 && totalPages > 0,
    },
  };
}

export function buildCursorPaginatedResponse<T extends { id: string }>(
  rowsWithExtra: T[],
  limit: number,
): CursorPaginatedResponse<T> {
  const hasNextPage = rowsWithExtra.length > limit;
  const data = hasNextPage ? rowsWithExtra.slice(0, limit) : rowsWithExtra;
  const lastItem = data[data.length - 1];

  return {
    data,
    meta: {
      limit,
      nextCursor: hasNextPage && lastItem ? lastItem.id : null,
      hasNextPage,
    },
  };
}

export function sendData<T>(res: Response, data: T, statusCode = 200): void {
  const payload: ApiSuccessResponse<T> = { data };
  res.status(statusCode).json(payload);
}
