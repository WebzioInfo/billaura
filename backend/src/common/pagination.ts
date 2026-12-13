import { BadRequestException } from "@nestjs/common";
import type { PaginationQueryDto } from "./dto/pagination-query.dto";

export function getMaxPageSize(): number {
  const configured = Number(process.env.MAX_PAGE_SIZE ?? 100);
  return Number.isFinite(configured) && configured > 0 ? Math.min(configured, 100) : 100;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface KeysetPaginatedResult<T> {
  data: T[];
  meta: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  };
}

export function getPagination(query: PaginationQueryDto) {
  const maxLimit = getMaxPageSize();
  const page = Math.max(1, Number(query.page) || 1);
  const rawLimit = query.limit !== undefined ? Number(query.limit) : 25;

  if (!Number.isFinite(rawLimit) || rawLimit < 1) {
    throw new BadRequestException("limit must be at least 1");
  }
  if (rawLimit > maxLimit) {
    throw new BadRequestException(`limit must not exceed ${maxLimit}`);
  }

  return {
    page,
    limit: rawLimit,
    skip: (page - 1) * rawLimit,
    take: rawLimit,
  };
}

export function toPaginatedResult<T>(
  data: T[],
  total: number,
  query: PaginationQueryDto,
): PaginatedResult<T> {
  const { page, limit } = getPagination(query);

  return {
    data,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Keyset/cursor pagination helper for large append-heavy tables.
 * Fetches `limit + 1` rows so the caller can determine `hasMore` without a COUNT(*).
 */
export function getKeysetPagination(query: PaginationQueryDto) {
  const { limit } = getPagination(query);
  return {
    limit,
    take: limit + 1,
    cursor: query.cursor ? { id: query.cursor } : undefined,
    skip: query.cursor ? 1 : 0,
  };
}

export function toKeysetPaginatedResult<T extends { id: string }>(
  rows: T[],
  query: PaginationQueryDto,
): KeysetPaginatedResult<T> {
  const { limit } = getPagination(query);
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore && data.length > 0 ? data[data.length - 1].id : null;

  return {
    data,
    meta: {
      limit,
      nextCursor,
      hasMore,
    },
  };
}
