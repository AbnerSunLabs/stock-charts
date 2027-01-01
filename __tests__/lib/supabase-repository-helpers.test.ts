import type { SupabaseClient } from '@supabase/supabase-js';
import {
  fetchAllPaginatedRows,
  mapPostgrestError,
  parseFiniteNumber,
  requireAuthenticatedUserId,
} from '@/lib/supabase/repository-helpers';
import {
  mapLedgerItem,
  mapMember,
  mapPolicy,
} from '@/lib/supabase/family-finance/mappers';

describe('supabase repository-helpers', () => {
  it('parseFiniteNumber 正确解析合法数字并过滤非法/非正数', () => {
    expect(parseFiniteNumber(12.5)).toBe(12.5);
    expect(parseFiniteNumber('0.875')).toBe(0.875);
    expect(parseFiniteNumber(0)).toBe(0);
    expect(parseFiniteNumber(0, { positiveOnly: true })).toBeNull();
    expect(parseFiniteNumber(-1, { positiveOnly: true })).toBeNull();
    expect(parseFiniteNumber('')).toBeNull();
    expect(parseFiniteNumber('NaN')).toBeNull();
    expect(parseFiniteNumber(null)).toBeNull();
  });

  it('fetchAllPaginatedRows 自动翻页并在不足一页时终止', async () => {
    const offsets: number[] = [];
    const rows = await fetchAllPaginatedRows<number>(
      async (offset, pageSize) => {
        offsets.push(offset);
        if (offset === 0) return Array.from({ length: pageSize }, (_, i) => i);
        return [100, 101];
      },
      { pageSize: 3, maxRows: 100 }
    );

    expect(offsets).toEqual([0, 3]);
    expect(rows).toEqual([0, 1, 2, 100, 101]);
  });

  it('requireAuthenticatedUserId 未登录时抛指定提示', async () => {
    const client = {
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
    } as unknown as SupabaseClient;

    await expect(requireAuthenticatedUserId(client, '未登录')).rejects.toThrow(
      '未登录'
    );
  });

  it('mapPostgrestError 按错误码映射到业务文案', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(
        mapPostgrestError(
          'test',
          { code: '23505', message: 'dup' },
          { duplicate: '重复名称' }
        ).message
      ).toBe('重复名称');
      expect(
        mapPostgrestError(
          'test',
          { code: 'PGRST205', message: 'missing' },
          { missingTable: '表未就绪' }
        ).message
      ).toBe('表未就绪');
      expect(
        mapPostgrestError('test', { code: '99999', message: 'boom' }).message
      ).toBe('操作失败，请稍后重试');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('family-finance mappers 运行时枚举校验', () => {
  it('拒绝非法成员角色、账目分类与保单状态', () => {
    expect(() =>
      mapMember({
        id: '1',
        user_id: 'u',
        name: '我',
        role: 'invalid_role',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      })
    ).toThrow('成员角色数据异常，请刷新页面重试');

    expect(() =>
      mapLedgerItem({
        id: '1',
        user_id: 'u',
        member_id: 'm',
        side: 'asset',
        category: 'bad_cat',
        name: '现金',
        amount: 100,
        four_pot: null,
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      })
    ).toThrow('账目分类数据异常，请刷新页面重试');

    expect(() =>
      mapPolicy({
        id: '1',
        user_id: 'u',
        member_id: 'm',
        policy_type: 'life',
        name: '寿险',
        coverage_amount: 1000,
        annual_premium: 100,
        status: 'unknown_status',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      })
    ).toThrow('保单状态数据异常，请刷新页面重试');
  });
});
