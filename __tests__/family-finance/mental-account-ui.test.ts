/** @jest-environment node */

import { createElement } from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { FamilyAmountVisibilityProvider } from '@/components/family/family-amount-visibility';
import { FamilyMentalGoalsRingsChart } from '@/components/family/family-mental-goals-rings-chart';
import type { MentalGoalOverview } from '@/types/family-finance';

const root = join(__dirname, '../..');

describe('mental account priority UI contracts', () => {
  it('表单、Repository 与单卡同心环总览结构齐全', () => {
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
      join(root, 'src/components/family/family-mental-goals-rings-chart.tsx'),
      'utf8'
    );

    expect(panel).toContain("name=\"priority\"");
    expect(panel).toContain("name=\"startDate\"");
    expect(panel).toContain('FamilyMentalGoalsRingsChart');
    expect(panel).toContain('buildMentalGoalOverview');
    expect(panel).toContain('groupMentalAccountsByPriority');
    expect(panel).toContain('family-mental-accounts-card');
    expect(panel).toContain(
      'className="family-finance-primary-action family-finance-action--primary"'
    );
    expect(panel).toContain('+ 添加心理账户');
    expect(panel).toContain(
      '还没有设立心理账户，点击「添加心理账户」开始规划目标'
    );
    expect(panel).toContain('family-mental-accounts-split');
    expect(panel).toContain('family-mental-overview-aside');
    expect(panel).not.toContain('family-mental-accounts-group__subtotal');
    expect(panel).not.toContain('FamilyMentalGoalsBarChart');

    expect(repo).toContain('priority:');
    expect(repo).toContain('start_date');
    expect(repo).toContain('startDate:');
    expect(repo).toContain("order('priority'");
    expect(repo).toContain("order('target_date'");

    expect(chart).toContain('family-mental-rings-aside');
    expect(chart).toContain('family-mental-rings-kv-pair');
    expect(chart).toContain('family-mental-rings-card');
    expect(chart).toContain('family-mental-rings-tooltip');
    expect(chart).toContain('近期兜底');
    expect(chart).toContain('中期规划');
    expect(chart).toContain('长期基石');
  });

  it('同心防线环图渲染刊物三线表且金额隐藏态不泄露金额', () => {
    const overview: MentalGoalOverview = {
      totalAccounts: 2,
      totalTarget: 2010000,
      totalCurrent: 502000,
      totalRemaining: 1508000,
      totalDepositRatio: 502000 / 2010000,
      totalWeightedTimeRatio: 0.1,
      paceCounts: { ahead: 1, on_track: 0, behind: 1 },
      tiers: [
        {
          priority: 'P0',
          accountCount: 1,
          targetSum: 10000,
          currentSum: 2000,
          remainingSum: 8000,
          depositRatio: 0.2,
          rawDepositRatio: 0.2,
          weightedTimeRatio: 1,
          paceStatus: 'behind',
        },
        {
          priority: 'P1',
          accountCount: 0,
          targetSum: 0,
          currentSum: 0,
          remainingSum: 0,
          depositRatio: 0,
          rawDepositRatio: 0,
          weightedTimeRatio: 0,
          paceStatus: 'on_track',
        },
        {
          priority: 'P2',
          accountCount: 1,
          targetSum: 2000000,
          currentSum: 500000,
          remainingSum: 1500000,
          depositRatio: 0.25,
          rawDepositRatio: 0.25,
          weightedTimeRatio: 0.05,
          paceStatus: 'ahead',
        },
      ],
    };

    const visibleHtml = renderToStaticMarkup(
      FamilyAmountVisibilityProvider({
        value: true,
        children: createElement(FamilyMentalGoalsRingsChart, {
          overview,
          selectedPriority: 'P0',
          onSelectPriority: () => {},
        }),
      })
    );
    expect(visibleHtml).toContain('P0 近期兜底');
    expect(visibleHtml).toContain('20.00%');
    expect(visibleHtml).toContain('50.2万');
    expect(visibleHtml).toContain('2000元');
    expect(visibleHtml).toContain('aria-pressed="true"');
    expect(visibleHtml).toContain('领先 1');

    const maskedHtml = renderToStaticMarkup(
      FamilyAmountVisibilityProvider({
        value: false,
        children: createElement(FamilyMentalGoalsRingsChart, {
          overview,
          selectedPriority: null,
          onSelectPriority: () => {},
        }),
      })
    );
    expect(maskedHtml).toContain('家庭总进度');
    expect(maskedHtml).toContain('****');
    expect(maskedHtml).not.toContain('50.2万');
    expect(maskedHtml).not.toContain('201万');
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
