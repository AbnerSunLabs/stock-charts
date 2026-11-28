import {
  POSITION_DRAFT_STORAGE_KEY,
  clearPositionDraft,
  countDraftItems,
  isDraftEmpty,
  loadPositionDraft,
  savePositionDraft,
  type PositionDraft,
} from '@/components/sunburst/position-draft-storage';

function writeRawDraft(raw: string): void {
  window.localStorage.setItem(POSITION_DRAFT_STORAGE_KEY, raw);
}

describe('sunburst position draft storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('保存后可完整恢复草稿', () => {
    const draft: PositionDraft = {
      totalInvestment: 1_000_000,
      leafAmounts: {
        'A股/价值/红利': 200_000,
        '海外成熟/美国/标普500': 100_000.5,
      },
    };
    savePositionDraft(draft);

    expect(loadPositionDraft()).toEqual(draft);
  });

  it('总投资额为 null（留空按持仓合计）也能保存恢复', () => {
    const draft: PositionDraft = {
      totalInvestment: null,
      leafAmounts: { 'A股/行业/传媒': 3_000 },
    };
    savePositionDraft(draft);

    expect(loadPositionDraft()).toEqual(draft);
  });

  it('空表单保存会移除草稿键，读取返回 null', () => {
    savePositionDraft({
      totalInvestment: 500,
      leafAmounts: { 'A股/价值/红利': 100 },
    });
    savePositionDraft({ totalInvestment: null, leafAmounts: {} });

    expect(window.localStorage.getItem(POSITION_DRAFT_STORAGE_KEY)).toBeNull();
    expect(loadPositionDraft()).toBeNull();
  });

  it('无草稿时读取返回 null', () => {
    expect(loadPositionDraft()).toBeNull();
  });

  it('损坏 JSON 静默回退 null', () => {
    writeRawDraft('{not json');
    expect(loadPositionDraft()).toBeNull();
  });

  it('空字符串草稿回退 null', () => {
    writeRawDraft('');
    expect(loadPositionDraft()).toBeNull();
  });

  it('结构不合法回退 null：顶层为数组', () => {
    writeRawDraft('[]');
    expect(loadPositionDraft()).toBeNull();
  });

  it('结构不合法回退 null：leafAmounts 为数组', () => {
    writeRawDraft(
      JSON.stringify({ totalInvestment: 100, leafAmounts: ['A股/价值/红利'] })
    );
    expect(loadPositionDraft()).toBeNull();
  });

  it('结构不合法回退 null：叶子金额为负数或字符串', () => {
    writeRawDraft(
      JSON.stringify({ totalInvestment: 100, leafAmounts: { 'A股/价值/红利': -1 } })
    );
    expect(loadPositionDraft()).toBeNull();

    writeRawDraft(
      JSON.stringify({
        totalInvestment: 100,
        leafAmounts: { 'A股/价值/红利': '200' },
      })
    );
    expect(loadPositionDraft()).toBeNull();
  });

  it('总投资额为非法值（字符串 / 负数 / NaN）回退 null', () => {
    writeRawDraft(
      JSON.stringify({ totalInvestment: 'abc', leafAmounts: {} })
    );
    expect(loadPositionDraft()).toBeNull();

    writeRawDraft(
      JSON.stringify({ totalInvestment: -100, leafAmounts: {} })
    );
    expect(loadPositionDraft()).toBeNull();

    writeRawDraft(
      JSON.stringify({ totalInvestment: NaN, leafAmounts: {} })
    );
    expect(loadPositionDraft()).toBeNull();
  });

  it('仅存空叶子对象与合法总额的草稿可恢复（共 1 项）', () => {
    writeRawDraft(JSON.stringify({ totalInvestment: 1_000, leafAmounts: {} }));
    expect(loadPositionDraft()).toEqual({
      totalInvestment: 1_000,
      leafAmounts: {},
    });
  });

  it('countDraftItems：叶子数 + 已填总投资额计 1 条', () => {
    expect(
      countDraftItems({
        totalInvestment: null,
        leafAmounts: { 'A股/价值/红利': 1, 'A股/行业/科技': 2 },
      })
    ).toBe(2);
    expect(
      countDraftItems({ totalInvestment: 1_000, leafAmounts: {} })
    ).toBe(1);
    expect(countDraftItems({ totalInvestment: null, leafAmounts: {} })).toBe(0);
  });

  it('isDraftEmpty：无总额且无叶子才算空', () => {
    expect(isDraftEmpty({ totalInvestment: null, leafAmounts: {} })).toBe(true);
    expect(isDraftEmpty({ totalInvestment: 1, leafAmounts: {} })).toBe(false);
    expect(
      isDraftEmpty({ totalInvestment: null, leafAmounts: { 'A股/价值/红利': 1 } })
    ).toBe(false);
  });

  it('clearPositionDraft 移除草稿键，可重复调用', () => {
    savePositionDraft({
      totalInvestment: 1,
      leafAmounts: { 'A股/价值/红利': 1 },
    });
    clearPositionDraft();
    clearPositionDraft();

    expect(window.localStorage.getItem(POSITION_DRAFT_STORAGE_KEY)).toBeNull();
  });
});
