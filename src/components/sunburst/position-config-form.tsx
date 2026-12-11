'use client';

import { Collapse, Input, InputNumber, Space } from 'antd';
import { useMemo, useState, type ReactNode } from 'react';
import {
  buildPositionPathMap,
  formatPercentage,
  formatYuan,
  getUnallocatedAmount,
  roundAmount,
  sumAllocatedAmount,
  type PositionNodeResult,
} from '@/lib/sunburst/calculate-position-tree';
import {
  collectAllPaths,
  POSITION_CATEGORY_TREE,
  POSITION_META,
  type CategoryNode,
} from '@/lib/sunburst/position-category-tree';

/** 千分位展示；空值不格式化为 "0" 或 "undefined" */
function formatAmountDisplay(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === '') return '';
  const num = Number(value);
  if (Number.isNaN(num)) return '';
  const [intPart, decPart] = num.toFixed(2).split('.');
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (decPart === '00') return intFormatted;
  return `${intFormatted}.${decPart}`;
}

/** 解析输入为数字，空字符串返回 NaN 以便 InputNumber 进入编辑态 */
function parseAmountDisplay(value: string | undefined): number {
  const cleaned = (value ?? '').replace(/,/g, '').trim();
  if (cleaned === '') return Number.NaN;
  return Number(cleaned);
}

const AMOUNT_INPUT_CLASS = 'sunburst-amount-input w-full min-w-0';

interface PositionConfigFormProps {
  totalInvestment: number | null;
  onTotalInvestmentChange: (value: number | null) => void;
  leafAmounts: Record<string, number>;
  onLeafAmountChange: (path: string, value: number | null) => void;
  calculatedNodes: PositionNodeResult[];
  warnings: string[];
  /** 卡片底部操作区插槽（生成图表 / 示例 / 清空等） */
  footer?: ReactNode;
}

/** 金额输入框（元，最多两位小数）；空值用 null，避免受控 0 导致无法继续输入 */
function YuanInput({
  value,
  onChange,
  placeholder,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
}) {
  return (
    <Space.Compact className="w-full min-w-0 max-w-full sm:max-w-[180px]">
      <InputNumber
        min={0}
        precision={2}
        step={0.01}
        className={AMOUNT_INPUT_CLASS}
        placeholder={placeholder}
        controls
        value={value}
        formatter={formatAmountDisplay}
        parser={parseAmountDisplay}
        onChange={v => {
          if (v === null || v === undefined || Number.isNaN(Number(v))) {
            onChange(null);
            return;
          }
          onChange(roundAmount(Number(v)));
        }}
      />
      <Input
        readOnly
        tabIndex={-1}
        value="元"
        aria-hidden
        className="sunburst-amount-unit"
      />
    </Space.Compact>
  );
}

/**
 * 状态变化：校验警告出现/消失——外层 grid-rows 0fr→1fr 折叠展开（不推挤兄弟布局，
 * 不用 max-height hack），内层内容随之淡入；时长曲线走 medium/small token，
 * reduced-motion 下归零立即到终态。
 */
function WarningsDisclosure({ warnings }: { warnings: string[] }) {
  const open = warnings.length > 0;
  return (
    <div
      className={`grid [transition:grid-template-rows_var(--motion-duration-medium)_var(--motion-ease-out)] ${
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
      }`}
      aria-hidden={!open}
    >
      <div
        className={`overflow-hidden [transition:opacity_var(--motion-duration-small)_var(--motion-ease-out)] ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="pb-4" role="alert">
          {warnings.map(w => (
            <p key={w} className="m-0 text-[0.8125rem] text-amber-600">
              {w}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 节点汇总行：名称 + 金额 + 占比 */
function SummaryCells({
  name,
  amount,
  percentage,
  indent = 0,
}: {
  name: string;
  amount: number;
  percentage: string;
  indent?: number;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 flex-1 min-w-0"
      style={{ paddingLeft: indent * 12 }}
    >
      <span className="font-medium text-[var(--text-primary)] min-w-[4em]">{name}</span>
      <span className="text-[0.8125rem] text-[var(--text-muted)] tabular-nums">
        {formatYuan(amount)} 元
      </span>
      <span className="text-[0.8125rem] font-semibold text-[var(--accent)] tabular-nums">
        {percentage}
      </span>
    </div>
  );
}

/** 叶子节点行（保留 flex flex-wrap items-center 供 E2E 定位；移除与输入框重复的「汇总」金额） */
function LeafRow({
  path,
  name,
  percentage,
  leafValue,
  onLeafAmountChange,
  indent,
}: {
  path: string;
  name: string;
  percentage: string;
  leafValue: number | null;
  onLeafAmountChange: (path: string, value: number | null) => void;
  indent: number;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)] last:border-b-0"
      style={{ paddingLeft: indent * 8 }}
    >
      <span className="font-medium text-[13px] text-[var(--text-primary)] min-w-[4em]">{name}</span>
      <div className="flex items-center gap-2 ml-auto">
        <YuanInput value={leafValue} onChange={v => onLeafAmountChange(path, v)} />
        <span className="w-[3.75rem] text-right text-xs font-semibold text-[var(--text-accent)] tabular-nums">
          {percentage}
        </span>
      </div>
    </div>
  );
}

/** 递归渲染分类分支 */
function CategoryBranch({
  node,
  parentPath,
  pathMap,
  leafAmounts,
  onLeafAmountChange,
  depth,
}: {
  node: CategoryNode;
  parentPath: string;
  pathMap: Map<string, PositionNodeResult>;
  leafAmounts: Record<string, number>;
  onLeafAmountChange: (path: string, value: number | null) => void;
  depth: number;
}) {
  const path = parentPath ? `${parentPath}/${node.name}` : node.name;
  const computed = pathMap.get(path);
  const amount = computed?.amount ?? 0;
  const percentage = computed?.percentage ?? '0.00%';
  const isLeaf = !node.children?.length;

  if (isLeaf) {
    return (
      <LeafRow
        path={path}
        name={node.name}
        percentage={percentage}
        leafValue={leafAmounts[path] ?? null}
        onLeafAmountChange={onLeafAmountChange}
        indent={depth}
      />
    );
  }

  return (
    <Collapse
      defaultActiveKey={[path]}
      bordered={false}
      className="sunburst-category-collapse bg-transparent [&_.ant-collapse-item]:border-[var(--border-subtle)]"
      items={[
        {
          key: path,
          label: (
            <SummaryCells
              name={node.name}
              amount={amount}
              percentage={percentage}
              indent={0}
            />
          ),
          children: (
            <div className="flex flex-col gap-0 pl-2">
              {node.children!.map(child => (
                <CategoryBranch
                  key={`${path}/${child.name}`}
                  node={child}
                  parentPath={path}
                  pathMap={pathMap}
                  leafAmounts={leafAmounts}
                  onLeafAmountChange={onLeafAmountChange}
                  depth={depth + 1}
                />
              ))}
            </div>
          ),
        },
      ]}
    />
  );
}

/**
 * 旭日图持仓配置表单：总投资额 + 可折叠树形金额录入 + 占比展示。
 */
export function PositionConfigForm({
  totalInvestment,
  onTotalInvestmentChange,
  leafAmounts,
  onLeafAmountChange,
  calculatedNodes,
  warnings,
  footer,
}: PositionConfigFormProps) {
  const pathMap = useMemo(
    () => buildPositionPathMap(calculatedNodes),
    [calculatedNodes]
  );

  const allocated = useMemo(
    () => sumAllocatedAmount(calculatedNodes),
    [calculatedNodes]
  );

  const unallocated = useMemo(
    () => getUnallocatedAmount(totalInvestment ?? 0, calculatedNodes),
    [totalInvestment, calculatedNodes]
  );

  // 总额留空时按持仓合计作图：百分比按已填金额自归一，显示提示交代口径
  const totalForDisplay = totalInvestment ?? allocated;
  const allocatedPct = useMemo(
    () => formatPercentage(allocated, totalForDisplay),
    [allocated, totalForDisplay]
  );
  const autoTotal =
    totalInvestment == null && allocated > 0;

  const rootKeys = useMemo(() => POSITION_CATEGORY_TREE.map(n => n.name), []);
  const [activeKeys, setActiveKeys] = useState<string[]>(() => rootKeys);
  const allExpanded = activeKeys.length === rootKeys.length;
  const toggleAllGroups = () => {
    setActiveKeys(prev => (prev.length === rootKeys.length ? [] : rootKeys));
  };
  // 保留 collectAllPaths 引用不再需要时省略，避免未用告警
  void collectAllPaths;

  return (
    <section
      className="flex flex-col bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl overflow-hidden"
      aria-label="持仓配置"
    >
      <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)]">
        <header className="mb-3 flex items-center justify-between gap-2">
          <h1 className="font-[var(--font-display)] text-[1.125rem] sm:text-[1.25rem] font-semibold tracking-[-0.025em] text-[var(--text-primary)] m-0">
            {POSITION_META.name}
          </h1>
          <button
            type="button"
            onClick={toggleAllGroups}
            className="px-2.5 py-1 text-xs font-medium rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-accent)] hover:border-[var(--border-selected)] cursor-pointer transition-colors"
          >
            {allExpanded ? '全部收起' : '全部展开'}
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <label className="text-[13px] font-medium text-[var(--text-primary)]">
              总投资额
            </label>
            <div className="text-xs text-[var(--text-muted)] tabular-nums">
              已分配 {formatYuan(allocated)} 元（{allocatedPct}）· 未分配 {formatYuan(unallocated)} 元
              {autoTotal ? '（按持仓合计）' : ''}
            </div>
          </div>
          <YuanInput
            value={totalInvestment}
            onChange={onTotalInvestmentChange}
            placeholder="请输入总投资额"
          />
        </div>

        <WarningsDisclosure warnings={warnings} />
      </div>

      <div className="px-3 py-2 sm:px-4 lg:max-h-[calc(100vh-310px)] lg:overflow-y-auto">
        <Collapse
          activeKey={activeKeys}
          onChange={keys =>
            setActiveKeys(Array.isArray(keys) ? keys.map(String) : [String(keys)])
          }
          bordered={false}
          className="sunburst-root-collapse bg-transparent [&_.ant-collapse-header]:!py-2.5 [&_.ant-collapse-header]:!px-1 [&_.ant-collapse-content-box]:!pt-0 [&_.ant-collapse-content-box]:!pb-2 [&_.ant-collapse-content-box]:!px-1"
          items={POSITION_CATEGORY_TREE.map(node => {
            const path = node.name;
            const computed = pathMap.get(path);
            return {
              key: path,
              label: (
                <SummaryCells
                  name={node.name}
                  amount={computed?.amount ?? 0}
                  percentage={computed?.percentage ?? '0.00%'}
                />
              ),
              children: (
                <div className="flex flex-col gap-0 pl-1">
                  {node.children?.map(child => (
                    <CategoryBranch
                      key={`${path}/${child.name}`}
                      node={child}
                      parentPath={path}
                      pathMap={pathMap}
                      leafAmounts={leafAmounts}
                      onLeafAmountChange={onLeafAmountChange}
                      depth={1}
                    />
                  ))}
                </div>
              ),
            };
          })}
        />
      </div>

      {footer ? (
        <div className="px-4 py-3 sm:px-5 bg-[var(--bg-deep)] border-t border-[var(--border-subtle)]">
          {footer}
        </div>
      ) : null}
    </section>
  );
}
