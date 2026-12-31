import type { SupabaseClient } from '@supabase/supabase-js';
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import { createDefaultMortgagePlanPayload } from '@/lib/family-finance/mortgage-engine';

function createMortgageClient(options?: {
  userId?: string | null;
  selectRow?: Record<string, unknown> | null;
  selectError?: { code?: string; message: string } | null;
  upsertRow?: Record<string, unknown> | null;
  upsertError?: { code?: string; message: string } | null;
}) {
  const userId = options && 'userId' in options ? options.userId : 'user-1';
  const maybeSingle = jest.fn().mockResolvedValue({
    data: options?.selectRow ?? null,
    error: options?.selectError ?? null,
  });
  const eq = jest.fn(() => ({ maybeSingle }));
  const selectGet = jest.fn(() => ({ eq }));

  const single = jest.fn().mockResolvedValue({
    data: options?.upsertRow ?? null,
    error: options?.upsertError ?? null,
  });
  const selectUpsert = jest.fn(() => ({ single }));
  const upsert = jest.fn(() => ({ select: selectUpsert }));

  const client = {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
    from: jest.fn(() => ({
      select: selectGet,
      upsert,
    })),
  } as unknown as SupabaseClient;

  return { client, eq, upsert };
}

describe('FamilyFinanceRepository mortgage', () => {
  it('未保存过方案时返回 null，且按当前 user_id 隔离查询', async () => {
    const { client, eq } = createMortgageClient({ selectRow: null });
    const repo = new FamilyFinanceRepository(client);

    const plan = await repo.getMortgagePlan();
    expect(plan).toBeNull();
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
  });

  it('保存时以当前登录 user_id 原子 UPSERT（onConflict: user_id）', async () => {
    const payload = createDefaultMortgagePlanPayload();
    const returnedRow = {
      id: 'plan-1',
      user_id: 'user-1',
      schema_version: 1,
      name: payload.name,
      loan_mode: payload.loanMode,
      commercial_config: payload.commercialConfig,
      provident_config: payload.providentConfig,
      rate_changes: payload.rateChanges,
      prepayments: payload.prepayments,
      include_history_prepayments: true,
      created_at: '2026-12-31T00:00:00Z',
      updated_at: '2026-12-31T00:00:00Z',
    };
    const { client, upsert } = createMortgageClient({ upsertRow: returnedRow });
    const repo = new FamilyFinanceRepository(client);

    const saved = await repo.upsertMortgagePlan(payload);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        loan_mode: 'combo',
        schema_version: 1,
      }),
      { onConflict: 'user_id' }
    );
    expect(saved.id).toBe('plan-1');
    expect(saved.userId).toBe('user-1');
    expect(saved.commercialConfig.principalWan).toBe(150);
  });

  it('未登录时拒绝读写，绝不发送表请求', async () => {
    const { client } = createMortgageClient({ userId: null });
    const repo = new FamilyFinanceRepository(client);

    await expect(repo.getMortgagePlan()).rejects.toThrow('未登录');
    await expect(
      repo.upsertMortgagePlan(createDefaultMortgagePlanPayload())
    ).rejects.toThrow('未登录');
    expect(client.from).not.toHaveBeenCalled();
  });

  it('保存前拦截非法参数（如 0 本金），且数据库异常向上抛出以保留前端草稿', async () => {
    const invalid = createDefaultMortgagePlanPayload();
    invalid.commercialConfig.principalWan = 0;
    const { client } = createMortgageClient();
    const repo = new FamilyFinanceRepository(client);

    await expect(repo.upsertMortgagePlan(invalid)).rejects.toThrow('商业贷款贷款金额');
    expect(client.from).not.toHaveBeenCalled();

    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { client: failClient } = createMortgageClient({
      upsertError: { code: '42501', message: 'row-level security violation' },
    });
    const failRepo = new FamilyFinanceRepository(failClient);
    await expect(
      failRepo.upsertMortgagePlan(createDefaultMortgagePlanPayload())
    ).rejects.toThrow('无权保存房贷方案');
    errSpy.mockRestore();
  });

  it('读取到残缺 JSON 字段时安全回退默认合法值而不崩溃', async () => {
    const { client } = createMortgageClient({
      selectRow: {
        id: 'plan-bad',
        user_id: 'user-1',
        schema_version: 0,
        name: '  ',
        loan_mode: 'invalid_mode',
        commercial_config: { principalWan: -5, years: 99, ratePct: 'NaN' },
        provident_config: null,
        rate_changes: [{ track: 'bad', date: '2025-01-01', ratePct: 3 }],
        prepayments: [{ track: 'commercial', date: 'invalid', amountWan: 10 }],
        include_history_prepayments: 'yes',
      },
    });
    const repo = new FamilyFinanceRepository(client);
    const plan = await repo.getMortgagePlan();

    expect(plan).not.toBeNull();
    expect(plan?.loanMode).toBe('combo');
    expect(plan?.commercialConfig.principalWan).toBe(150);
    expect(plan?.rateChanges).toEqual([]);
    expect(plan?.prepayments).toEqual([]);
    expect(plan?.includeHistoryPrepayments).toBe(true);
  });
});
