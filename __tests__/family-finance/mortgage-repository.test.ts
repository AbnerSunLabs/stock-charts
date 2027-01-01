import type { SupabaseClient } from '@supabase/supabase-js';
import { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import {
  CorruptMortgagePlanError,
  MortgagePlanConflictError,
} from '@/lib/supabase/family-finance/mortgage';
import { createDefaultMortgagePlanPayload } from '@/lib/family-finance/mortgage-engine';

function createMortgageClient(options?: {
  userId?: string | null;
  selectRow?: Record<string, unknown> | null;
  selectError?: { code?: string; message: string } | null;
  upsertRow?: Record<string, unknown> | null;
  upsertError?: { code?: string; message: string } | null;
  insertRow?: Record<string, unknown> | null;
  insertError?: { code?: string; message: string } | null;
  updateRow?: Record<string, unknown> | null;
  updateError?: { code?: string; message: string } | null;
}) {
  const userId = options && 'userId' in options ? options.userId : 'user-1';
  const maybeSingleGet = jest.fn().mockResolvedValue({
    data: options?.selectRow ?? null,
    error: options?.selectError ?? null,
  });
  const eqGet = jest.fn(() => ({ maybeSingle: maybeSingleGet }));
  const selectGet = jest.fn(() => ({ eq: eqGet }));

  const singleUpsert = jest.fn().mockResolvedValue({
    data: options?.upsertRow ?? null,
    error: options?.upsertError ?? null,
  });
  const selectUpsert = jest.fn(() => ({ single: singleUpsert }));
  const upsert = jest.fn(() => ({ select: selectUpsert }));

  const singleInsert = jest.fn().mockResolvedValue({
    data: options?.insertRow ?? null,
    error: options?.insertError ?? null,
  });
  const selectInsert = jest.fn(() => ({ single: singleInsert }));
  const insert = jest.fn(() => ({ select: selectInsert }));

  const maybeSingleUpdate = jest.fn().mockResolvedValue({
    data: options?.updateRow ?? null,
    error: options?.updateError ?? null,
  });
  const selectUpdate = jest.fn(() => ({ maybeSingle: maybeSingleUpdate }));
  const eqUpdatedAt = jest.fn(() => ({ select: selectUpdate }));
  const eqUserIdUpdate = jest.fn(() => ({ eq: eqUpdatedAt }));
  const update = jest.fn(() => ({ eq: eqUserIdUpdate }));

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
      insert,
      update,
    })),
  } as unknown as SupabaseClient;

  return { client, eqGet, upsert, insert, update, eqUpdatedAt };
}

function makeValidRow(overrides?: Record<string, unknown>) {
  const payload = createDefaultMortgagePlanPayload();
  return {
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
    ...overrides,
  };
}

describe('FamilyFinanceRepository mortgage', () => {
  it('未保存过方案时返回 null，且按当前 user_id 隔离查询', async () => {
    const { client, eqGet } = createMortgageClient({ selectRow: null });
    const repo = new FamilyFinanceRepository(client);

    const plan = await repo.getMortgagePlan();
    expect(plan).toBeNull();
    expect(eqGet).toHaveBeenCalledWith('user_id', 'user-1');
  });

  it('未传 expectedUpdatedAt 时使用原子 UPSERT；首次新建（expectedUpdatedAt: null）遇 23505 抛冲突错误', async () => {
    const payload = createDefaultMortgagePlanPayload();
    const row = makeValidRow();
    const { client, upsert } = createMortgageClient({ upsertRow: row });
    const repo = new FamilyFinanceRepository(client);

    const saved = await repo.upsertMortgagePlan(payload);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'user-1', loan_mode: 'combo' }),
      { onConflict: 'user_id' }
    );
    expect(saved.id).toBe('plan-1');

    const { client: raceClient, insert } = createMortgageClient({
      insertError: { code: '23505', message: 'duplicate key value violates unique constraint' },
    });
    const raceRepo = new FamilyFinanceRepository(raceClient);
    await expect(
      raceRepo.upsertMortgagePlan(payload, { expectedUpdatedAt: null })
    ).rejects.toThrow(MortgagePlanConflictError);
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('已有存档更新携带 expectedUpdatedAt，另一标签页改过时抛 MortgagePlanConflictError 保护不覆盖', async () => {
    const payload = createDefaultMortgagePlanPayload();
    const { client, update, eqUpdatedAt } = createMortgageClient({ updateRow: null });
    const repo = new FamilyFinanceRepository(client);

    await expect(
      repo.upsertMortgagePlan(payload, { expectedUpdatedAt: '2026-12-31T00:00:00Z' })
    ).rejects.toThrow(MortgagePlanConflictError);
    expect(update).toHaveBeenCalledTimes(1);
    expect(eqUpdatedAt).toHaveBeenCalledWith('updated_at', '2026-12-31T00:00:00Z');
  });

  it('未登录时拒绝读写，绝不发送表请求', async () => {
    const { client } = createMortgageClient({ userId: null });
    const repo = new FamilyFinanceRepository(client);

    await expect(repo.getMortgagePlan()).rejects.toThrow('登录状态已失效，请重新登录');
    await expect(
      repo.upsertMortgagePlan(createDefaultMortgagePlanPayload())
    ).rejects.toThrow('登录状态已失效，请重新登录');
    expect(client.from).not.toHaveBeenCalled();
  });

  it('未保存过方案时 getMortgagePlanSession 仍返回已认证 userId 供首存绑定', async () => {
    const { client, eqGet } = createMortgageClient({ selectRow: null });
    const repo = new FamilyFinanceRepository(client);

    const sessionRes = await repo.getMortgagePlanSession();
    expect(sessionRes.userId).toBe('user-1');
    expect(sessionRes.plan).toBeNull();
    expect(eqGet).toHaveBeenCalledWith('user_id', 'user-1');

    // 传入空 expectedUserId 必须拒绝保存（不可跳过账号比较）
    await expect(
      repo.upsertMortgagePlan(createDefaultMortgagePlanPayload(), {
        expectedUpdatedAt: null,
        expectedUserId: '',
      })
    ).rejects.toThrow('登录账号已变更');
  });

  it('读取到布尔值/数组等非数字金额时拒绝隐式强转并抛出 CorruptMortgagePlanError', async () => {
    const { client: boolAmtClient } = createMortgageClient({
      selectRow: makeValidRow({
        prepayments: [
          {
            id: 'bool_amt',
            track: 'commercial',
            date: '2025-01-01',
            amountWan: true,
            strategy: 'reduce_payment',
            source: 'history',
          },
        ],
      }),
    });
    await expect(
      new FamilyFinanceRepository(boolAmtClient).getMortgagePlan()
    ).rejects.toThrow(CorruptMortgagePlanError);

    const { client: arrAmtClient } = createMortgageClient({
      selectRow: makeValidRow({
        prepayments: [
          {
            id: 'arr_amt',
            track: 'commercial',
            date: '2025-01-01',
            amountWan: [1],
            strategy: 'reduce_payment',
            source: 'history',
          },
        ],
      }),
    });
    await expect(
      new FamilyFinanceRepository(arrAmtClient).getMortgagePlan()
    ).rejects.toThrow(CorruptMortgagePlanError);
  });

  it('读取到残缺 JSON、重复 ID 或更高版本方案时抛出 CorruptMortgagePlanError，绝不静默回退示例', async () => {
    const { client: badConfigClient } = createMortgageClient({
      selectRow: makeValidRow({
        commercial_config: { principalWan: -5, years: 99, ratePct: 'NaN' },
      }),
    });
    await expect(
      new FamilyFinanceRepository(badConfigClient).getMortgagePlan()
    ).rejects.toThrow(CorruptMortgagePlanError);

    const { client: futureVerClient } = createMortgageClient({
      selectRow: makeValidRow({ schema_version: 99 }),
    });
    await expect(
      new FamilyFinanceRepository(futureVerClient).getMortgagePlan()
    ).rejects.toThrow(CorruptMortgagePlanError);

    const { client: dupIdClient } = createMortgageClient({
      selectRow: makeValidRow({
        prepayments: [
          {
            id: 'same',
            track: 'commercial',
            date: '2025-01-01',
            amountWan: 10,
            strategy: 'reduce_payment',
            source: 'history',
          },
          {
            id: 'same',
            track: 'commercial',
            date: '2025-02-01',
            amountWan: 5,
            strategy: 'reduce_payment',
            source: 'history',
          },
        ],
      }),
    });
    await expect(
      new FamilyFinanceRepository(dupIdClient).getMortgagePlan()
    ).rejects.toThrow(CorruptMortgagePlanError);
  });

  it('读写 linkedLedgerItemId：缺键保持 undefined，null 解绑，空串归一，非法类型拒绝', async () => {
    const legacy = makeValidRow();
    const { client: legacyClient } = createMortgageClient({ selectRow: legacy });
    const legacyPlan = await new FamilyFinanceRepository(legacyClient).getMortgagePlan();
    expect(legacyPlan?.commercialConfig.linkedLedgerItemId).toBeUndefined();
    expect(
      Object.prototype.hasOwnProperty.call(
        legacyPlan?.commercialConfig ?? {},
        'linkedLedgerItemId'
      )
    ).toBe(false);

    const bound = makeValidRow({
      commercial_config: {
        ...createDefaultMortgagePlanPayload().commercialConfig,
        linkedLedgerItemId: '  lia-comm  ',
      },
      provident_config: {
        ...createDefaultMortgagePlanPayload().providentConfig,
        linkedLedgerItemId: null,
      },
    });
    const { client: boundClient } = createMortgageClient({ selectRow: bound });
    const boundPlan = await new FamilyFinanceRepository(boundClient).getMortgagePlan();
    expect(boundPlan?.commercialConfig.linkedLedgerItemId).toBe('lia-comm');
    expect(boundPlan?.providentConfig.linkedLedgerItemId).toBeNull();

    const emptyId = makeValidRow({
      commercial_config: {
        ...createDefaultMortgagePlanPayload().commercialConfig,
        linkedLedgerItemId: '   ',
      },
    });
    const { client: emptyClient } = createMortgageClient({ selectRow: emptyId });
    const emptyPlan = await new FamilyFinanceRepository(emptyClient).getMortgagePlan();
    expect(emptyPlan?.commercialConfig.linkedLedgerItemId).toBeNull();

    const badType = makeValidRow({
      commercial_config: {
        ...createDefaultMortgagePlanPayload().commercialConfig,
        linkedLedgerItemId: 12,
      },
    });
    const { client: badClient } = createMortgageClient({ selectRow: badType });
    await expect(
      new FamilyFinanceRepository(badClient).getMortgagePlan()
    ).rejects.toThrow(CorruptMortgagePlanError);

    const payload = createDefaultMortgagePlanPayload();
    payload.commercialConfig.linkedLedgerItemId = 'lia-comm';
    payload.providentConfig.linkedLedgerItemId = null;
    const savedRow = makeValidRow({
      commercial_config: payload.commercialConfig,
      provident_config: payload.providentConfig,
    });
    const { client: saveClient, upsert } = createMortgageClient({
      upsertRow: savedRow,
    });
    await new FamilyFinanceRepository(saveClient).upsertMortgagePlan(payload);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        commercial_config: expect.objectContaining({
          linkedLedgerItemId: 'lia-comm',
        }),
        provident_config: expect.objectContaining({
          linkedLedgerItemId: null,
        }),
      }),
      { onConflict: 'user_id' }
    );
  });

  it('保存前拦截非法参数、跨账号切换与 RLS 42501 错误', async () => {
    const invalid = createDefaultMortgagePlanPayload();
    invalid.commercialConfig.principalWan = -1;
    const { client } = createMortgageClient();
    await expect(
      new FamilyFinanceRepository(client).upsertMortgagePlan(invalid)
    ).rejects.toThrow('商业贷款贷款金额');
    expect(client.from).not.toHaveBeenCalled();

    // 账号切换拦截：页面绑定 user-A，但当前会话已切换为 user-1
    await expect(
      new FamilyFinanceRepository(client).upsertMortgagePlan(
        createDefaultMortgagePlanPayload(),
        { expectedUserId: 'user-A' }
      )
    ).rejects.toThrow('登录账号已变更');
    expect(client.from).not.toHaveBeenCalled();

    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { client: failClient } = createMortgageClient({
      upsertError: { code: '42501', message: 'row-level security violation' },
    });
    await expect(
      new FamilyFinanceRepository(failClient).upsertMortgagePlan(
        createDefaultMortgagePlanPayload()
      )
    ).rejects.toThrow('无权保存房贷方案');
    errSpy.mockRestore();
  });

  it('读写 principalWan 为 0 的方案严格对称且不报损坏', async () => {
    const payload = createDefaultMortgagePlanPayload();
    payload.commercialConfig.principalWan = 0;
    payload.providentConfig.principalWan = 0;
    const row = makeValidRow({
      commercial_config: payload.commercialConfig,
      provident_config: payload.providentConfig,
    });
    const { client: saveClient, upsert } = createMortgageClient({ upsertRow: row });
    const saved = await new FamilyFinanceRepository(saveClient).upsertMortgagePlan(
      payload
    );
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        commercial_config: expect.objectContaining({ principalWan: 0 }),
        provident_config: expect.objectContaining({ principalWan: 0 }),
      }),
      { onConflict: 'user_id' }
    );
    expect(saved.commercialConfig.principalWan).toBe(0);
    expect(saved.providentConfig.principalWan).toBe(0);

    const { client: readClient } = createMortgageClient({ selectRow: row });
    const loaded = await new FamilyFinanceRepository(readClient).getMortgagePlan();
    expect(loaded?.commercialConfig.principalWan).toBe(0);
    expect(loaded?.providentConfig.principalWan).toBe(0);
  });
});
