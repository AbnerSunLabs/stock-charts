/** @jest-environment node */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('FamilyLedgerPage amount visibility contract', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/family/family-ledger-page.tsx'),
    'utf8'
  );

  it('标题旁用统一的显隐切换按钮（眼睛图标叠层 crossfade），默认隐藏，并用 Provider 包裹', () => {
    // 眼睛图标硬编码已收口进 FamilyAmountVisibilityButton（渲染契约由
    // amount-visibility-ui.test.ts 覆盖），页面只负责挂载与持有状态
    expect(source).toContain('FamilyAmountVisibilityButton');
    // 防回退：页面源码不再直接引用眼睛图标
    expect(source).not.toContain('EyeFilled');
    expect(source).not.toContain('EyeInvisibleFilled');
    expect(source).toContain('family-finance-header__title-row');
    expect(source).toContain('FamilyAmountVisibilityProvider');
    // 显隐状态走三页共享源（localStorage 持久化），不再是页面各自的 useState
    expect(source).toContain('useFamilyAmountVisibilityState');
    expect(source).not.toContain('const [amountsVisible, setAmountsVisible] = useState(false)');
    expect(source).not.toContain('<Switch');
  });

  it('表格金额列走 FamilyAmountText 同宽掩码淡切，不整列重挂载', () => {
    expect(source).toContain('FamilyAmountText');
    expect(source).not.toContain('key={amountsVisible');
  });

  it('编辑弹窗内的转移金额相关信息同样接入显隐（下拉选项/最多占位/转移后余额）', () => {
    // 防回退：金额隐藏时「转移至」下拉选项、「最多」占位符与「转移后本条目余额」均需打码
    expect(source).toContain('visible: amountsVisible');
    expect(source).toContain('formatCny(editing.amount, { visible: amountsVisible })');
    expect(source).toContain(
      'formatCny(amountAfterTransfer, { visible: amountsVisible })'
    );
  });
});
