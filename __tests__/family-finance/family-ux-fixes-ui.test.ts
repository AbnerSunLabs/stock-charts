/** @jest-environment node */

/**
 * 家庭财务模块 UX 修复批次（金额显隐击穿/删除确认标准化/长表单防误触/
 * 错误提示统一/成员同步/空态/术语解释）的源码契约测试。
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');

function read(path: string): string {
  return readFileSync(join(root, path), 'utf8');
}

describe('删除确认标准化（destructive-confirm 契约）', () => {
  it('成员删除确认具备动作词 okText、danger 确认键、取消键与后果说明', () => {
    const overview = read('src/components/family/family-overview-page.tsx');
    expect(overview).toContain('删除成员「');
    expect(overview).toContain('成员删除后不可恢复');
    expect(overview).toMatch(/删除成员「[\s\S]*okText: '删除'/);
    expect(overview).toMatch(/删除成员「[\s\S]*okButtonProps: \{ danger: true \}/);
    expect(overview).toMatch(/删除成员「[\s\S]*cancelText: '取消'/);
  });

  it('心理账户删除确认移除废弃 okType，统一实心红「删除」；入口为明确的删除按钮', () => {
    const panel = read('src/components/family/family-mental-accounts-panel.tsx');
    expect(panel).not.toContain("okType: 'danger'");
    expect(panel).toMatch(/删除心理账户「[\s\S]*okText: '删除'/);
    expect(panel).toMatch(/删除心理账户「[\s\S]*okButtonProps: \{ danger: true \}/);
    expect(panel).toMatch(/删除心理账户「[\s\S]*cancelText: '取消'/);
    // X 图标入口已替换为动作词 danger link 按钮
    expect(panel).not.toContain('CloseOutlined');
    expect(panel).toContain('aria-label="编辑"');
  });

  it('保单删除 onOk 失败有反馈：catch + describeError + rethrow 保持确认框可重试', () => {
    const policies = read('src/components/family/family-policies-page.tsx');
    expect(policies).toMatch(
      /deletePolicy\(row\.id\);[\s\S]*?catch \(e\) \{[\s\S]*?describeError\(e, '删除失败，请重试'\)[\s\S]*?throw e;/
    );
  });
});

describe('错误提示统一走 describeError', () => {
  it('总览/保单/心理账户不再裸抛 error.message', () => {
    for (const path of [
      'src/components/family/family-overview-page.tsx',
      'src/components/family/family-policies-page.tsx',
      'src/components/family/family-mental-accounts-panel.tsx',
    ]) {
      const source = read(path);
      expect(source).not.toContain('e instanceof Error ? e.message');
      expect(source).toContain('describeError(');
    }
  });
});

describe('长表单弹窗防误触（maskClosable/keyboard/脏检查）', () => {
  const LONG_FORM_MODALS = [
    'src/components/family/family-ledger-page.tsx',
    'src/components/family/family-policies-page.tsx',
    'src/components/family/family-mental-accounts-panel.tsx',
  ];

  it('三处长表单 Modal 均禁遮罩点击与 ESC 关闭', () => {
    for (const path of LONG_FORM_MODALS) {
      const source = read(path);
      expect(source).toContain('maskClosable={false}');
      expect(source).toContain('keyboard={false}');
    }
  });

  it('表单脏（isFieldsTouched）时关闭先确认「放弃已填内容？」', () => {
    for (const path of LONG_FORM_MODALS) {
      const source = read(path);
      expect(source).toContain('isFieldsTouched()');
      expect(source).toContain('放弃已填内容？');
      expect(source).toContain("cancelText: '继续编辑'");
    }
  });
});

describe('成员改名与内嵌保单联动', () => {
  it('改名改为受控 Modal + Form：必填/全空格校验、失败 describeError、成功才关闭', () => {
    const rename = read('src/components/family/family-member-rename-modal.tsx');
    expect(rename).toContain('whitespace: true');
    expect(rename).toContain("describeError(e, '改名失败，请重试')");
    // 成功路径：提示后先 onCancel（关窗）再刷新
    expect(rename).toMatch(/message\.success\('已更新姓名'\);[\s\S]*onCancel\(\);/);

    const overview = read('src/components/family/family-overview-page.tsx');
    expect(overview).toContain('FamilyMemberRenameModal');
    // 防回退：不再使用 modal.confirm 内嵌 Input / getElementById 取值
    expect(overview).not.toContain('rename-member-input');
    expect(overview).not.toContain('getElementById');
  });

  it('总览向内嵌保单下发成员列表：增删改成员后被保人选项即时同步', () => {
    const overview = read('src/components/family/family-overview-page.tsx');
    expect(overview.match(/FamilyPoliciesPage embedded members=\{members\}/g)).toHaveLength(
      2
    );

    const policies = read('src/components/family/family-policies-page.tsx');
    expect(policies).toContain('externalMembers ?? members');
    expect(policies).toContain('effectiveMembers.map(m => ({ value: m.id, label: m.name }))');
  });
});

describe('空态与前置条件', () => {
  it('零资产时隐藏四笔钱/成员筛选器（加载中保持渲染避免闪现）', () => {
    const ledger = read('src/components/family/family-ledger-page.tsx');
    expect(ledger).toContain('!loading && assetItems.length === 0 ? null');
  });

  it('成员资产变动无历史时渲染 Empty 并交代下一步', () => {
    const ledger = read('src/components/family/family-ledger-page.tsx');
    expect(ledger).toContain('保存资产条目后，这里会按成员展示活钱 / 稳钱 / 长钱的每日走势');
  });

  it('零心理账户时目标总览不渲染空壳柱状图', () => {
    const panel = read('src/components/family/family-mental-accounts-panel.tsx');
    expect(panel).toMatch(
      /accounts\.length === 0 \?[\s\S]*还没有心理账户，左侧添加后[\s\S]*FamilyMentalGoalsBarChart/
    );
  });

  it('无可关联账目时「添加心理账户」禁用并说明前置条件', () => {
    const panel = read('src/components/family/family-mental-accounts-panel.tsx');
    expect(panel).toContain('const createGated = !loading && selectable.length === 0;');
    expect(panel).toContain('disabled={createGated}');
    expect(panel).toContain('先在资产记账中添加资产并标注活钱 / 稳钱 / 长钱，才能添加心理账户');
  });
});

describe('术语可解释性', () => {
  it('「四笔钱」字段带问号说明，如实解释为何下拉只有三档', () => {
    const ledger = read('src/components/family/family-ledger-page.tsx');
    expect(ledger).toContain('HelpTooltip title={FOUR_POT_HELP}');
    expect(ledger).toContain('第四笔「保障」由保单模块单独跟踪');
    expect(ledger).toContain('活钱：随时要用的钱');
    expect(ledger).toContain('稳钱：中短期要用的钱');
    expect(ledger).toContain('长钱：长期不动的钱');
  });

  it('优先级 P0/P1/P2 映射可读名并配问号说明（选项/分组/柱图 X 轴）', () => {
    const panel = read('src/components/family/family-mental-accounts-panel.tsx');
    expect(panel).toContain('MENTAL_PRIORITY_LABELS[value]');
    expect(panel).toContain('HelpTooltip title={PRIORITY_HELP}');
    expect(panel).toContain('P0 · 最高：刚性目标');

    const chart = read('src/components/family/family-mental-goals-bar-chart.tsx');
    expect(chart).toContain('MENTAL_PRIORITY_LABELS');
    expect(chart).toContain('labelFormatter: (value: string) => priorityLabel(value)');
  });

  it('保单覆盖摘要带图例与口径说明（仅统计有效保单）；操作按钮间距拉开', () => {
    const policies = read('src/components/family/family-policies-page.tsx');
    expect(policies).toContain('✓ 已覆盖 · ○ 未覆盖');
    expect(policies).toContain('仅统计状态为「有效」的保单');
    expect(policies).toContain('HelpTooltip');
    expect(policies).not.toContain('size={0}');
    expect(policies).toContain('size="middle"');
  });
});

describe('金额显隐击穿收口（编辑弹窗内）', () => {
  it('心理账户「关联账目」选项金额接入显隐', () => {
    const panel = read('src/components/family/family-mental-accounts-panel.tsx');
    expect(panel).toContain('visible: amountsVisible');
  });
});
