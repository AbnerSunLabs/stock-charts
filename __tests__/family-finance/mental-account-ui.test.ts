import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '../..');

describe('mental account priority UI contracts', () => {
  it('表单与 Repository 包含优先级与开始日期字段', () => {
    const panel = readFileSync(
      join(root, 'src/components/family/family-mental-accounts-panel.tsx'),
      'utf8'
    );
    const repo =
      readFileSync(
        join(root, 'src/lib/supabase/family-finance/mental-accounts.ts'),
        'utf8'
      ) +
      readFileSync(
        join(root, 'src/lib/supabase/family-finance/mappers.ts'),
        'utf8'
      );
    const chart = readFileSync(
      join(root, 'src/components/family/family-mental-goals-bar-chart.tsx'),
      'utf8'
    );

    expect(panel).toContain("name=\"priority\"");
    expect(panel).toContain("name=\"startDate\"");
    expect(panel).toContain('FamilyMentalGoalsBarChart');
    expect(panel).toContain('groupMentalAccountsByPriority');
    expect(panel).toContain('family-mental-accounts-card');
    expect(panel).toContain('family-mental-goals-card');
    expect(panel).toContain(
      'className="family-finance-primary-action family-finance-action--primary"'
    );
    expect(panel).toContain('+ 添加心理账户');
    expect(panel).toContain(
      '还没有设立心理账户，点击「添加心理账户」开始规划目标'
    );
    expect(panel).toContain('lg={16}');
    expect(panel).toContain('lg={8}');

    expect(repo).toContain('priority:');
    expect(repo).toContain('start_date');
    expect(repo).toContain('startDate:');
    expect(repo).toContain("order('priority'");
    expect(repo).toContain("order('target_date'");

    expect(chart).toContain('目标合计');
    expect(chart).toContain('已达成');
  });

  it('水波图展示关联账目名称', () => {
    const liquid = readFileSync(
      join(root, 'src/components/family/family-mental-account-liquid.tsx'),
      'utf8'
    );
    const panel = readFileSync(
      join(root, 'src/components/family/family-mental-accounts-panel.tsx'),
      'utf8'
    );

    expect(liquid).toContain('linkedAccountNames');
    expect(liquid).toContain('关联账目');
    expect(liquid).toContain('时间进度');
    expect(liquid).toContain('showLinkedAccounts');
    expect(panel).toContain('linkedAccountNames={linkedAccountNames}');
    expect(panel).toContain('name="showLinkedAccounts"');
    expect(panel).toContain('showLinkedAccounts={account.showLinkedAccounts}');
  });

  it('进度标签说明收在心理账户标题旁，标签与账户名同一行间隔 10px', () => {
    const panel = readFileSync(
      join(root, 'src/components/family/family-mental-accounts-panel.tsx'),
      'utf8'
    );

    expect(panel).toContain('family-finance-section__title">心理账户</h2>');
    expect(panel).toContain(
      '<HelpTooltip title={PACE_LOGIC_HELP} variant="rich" maxWidth={280} />'
    );
    expect(panel.match(/<HelpTooltip title=\{PACE_LOGIC_HELP\}/g)).toHaveLength(1);
    expect(panel).toContain('ml-[10px]');
    expect(panel).not.toContain('mt-1 flex min-w-0 items-center gap-1.5');
  });

  it('账目表包含创建与更新时间列', () => {
    const ledger = readFileSync(
      join(root, 'src/components/family/family-ledger-page.tsx'),
      'utf8'
    );
    expect(ledger).toContain("title: '创建时间'");
    expect(ledger).toContain("title: '更新时间'");
    expect(ledger).toContain('formatDateTime');
    expect(ledger).toContain('ellipsis: { showTitle: false }');
  });

  it('编辑资产时提供转移表单项且转空不删条目', () => {
    const ledger = readFileSync(
      join(root, 'src/components/family/family-ledger-page.tsx'),
      'utf8'
    );
    expect(ledger).toContain('name="transferToId"');
    expect(ledger).toContain('name="transferAmount"');
    expect(ledger).toContain('transferLedgerAmount');
    expect(ledger).toContain('转移后余额将归零，但仍会保留该条目');
  });

  it('总览心理账户整行且保单下移全宽', () => {
    const overview = readFileSync(
      join(root, 'src/components/family/family-overview-page.tsx'),
      'utf8'
    );
    expect(overview).toContain('FamilyMentalAccountsPanel');
    expect(overview).toContain('family-overview-mental-panel');
    expect(overview).toMatch(/family-overview-panels-row[\s\S]*Col xs=\{24\}[\s\S]*FamilyMentalAccountsPanel/);
    expect(overview).toMatch(/FamilyMentalAccountsPanel[\s\S]*Col xs=\{24\}[\s\S]*FamilyPoliciesPage/);
  });
});
