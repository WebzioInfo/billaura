import { BadRequestException } from '@nestjs/common';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import {
  getKeysetPagination,
  getPagination,
  toKeysetPaginatedResult,
  toPaginatedResult,
} from './pagination';

describe('Pagination helpers (Step 2.1)', () => {
  it('defaults to page=1 and limit=25', () => {
    const query = new PaginationQueryDto();
    expect(getPagination(query)).toEqual({
      page: 1,
      limit: 25,
      skip: 0,
      take: 25,
    });
  });

  it('rejects limit > 100 with BadRequestException (400)', () => {
    const query = new PaginationQueryDto();
    query.limit = 101;
    expect(() => getPagination(query)).toThrow(BadRequestException);
  });

  it('computes keyset pagination with nextCursor and hasMore', () => {
    const query = new PaginationQueryDto();
    query.limit = 2;
    expect(getKeysetPagination(query)).toEqual({
      limit: 2,
      take: 3,
      cursor: undefined,
      skip: 0,
    });

    const result = toKeysetPaginatedResult(
      [{ id: '1' }, { id: '2' }, { id: '3' }],
      query,
    );
    expect(result.data).toEqual([{ id: '1' }, { id: '2' }]);
    expect(result.meta).toEqual({
      limit: 2,
      nextCursor: '2',
      hasMore: true,
    });
  });

  it('formats offset paginated result', () => {
    const query = new PaginationQueryDto();
    query.page = 2;
    query.limit = 10;
    const res = toPaginatedResult(['a', 'b'], 25, query);
    expect(res.meta).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
  });
});
