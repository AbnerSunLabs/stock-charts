'use client';

import { Collapse, Input, InputNumber, Space } from 'antd';
import { useMemo } from 'react';
import {
  buildPositionPathMap,
  formatYuan,
  getUnallocatedAmount,
  roundAmount,
  sumAllocatedAmount,
  type PositionNodeResult,
} from '@/utils/calculate-position-tree';
import {
  collectAllPaths,
  POSITION_CATEGORY_TREE,
  type CategoryNode,
} from '@/utils/position-category-tree';
import { SUNBURST_TOOL_LABEL } from '@/components/research/research-catalog';
import { HelpTooltip } from '@/components/shared/help-tooltip';

/** 输入框千分位展示（两位小数），与汇总行 formatYuan 同款格式；空值不格式化 */
function formatAmountDisplay(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === '') return '';
  const num = Number(value);
  if (Number.isNaN(num)) return '';
  return formatYuan(num);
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
  /** 是否已从本地草稿恢复录入（控制表单顶部提示条） */
  draftRestored: boolean;
  /** 恢复提示展示的条目数（叶子金额数 + 总投资额） */
  restoredItemCount: number;
  /** 清空重填回调（破坏性操作，由页面负责 modal.confirm 二次确认） */
  onClearDraft: () => void;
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
    <Space.Compact className="w-full min-w-0 max-w-full sm:max-w-[240px]">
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

/** 叶子节点行 */
function LeafRow({
  path,
  name,
  amount,
  percentage,
  leafValue,
  onLeafAmountChange,
  indent,
}: {
  path: string;
  name: string;
  amount: number;
  percentage: string;
  leafValue: number | null;
  onLeafAmountChange: (path: string, value: number | null) => void;
  indent: number;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-3 py-2 border-b border-[var(--border-subtle)] last:border-b-0"
      style={{ paddingLeft: indent * 12 }}
    >
      <span className="font-medium text-[var(--text-primary)] min-w-[4em]">{name}</span>
      <YuanInput value={leafValue} onChange={v => onLeafAmountChange(path, v)} />
      <span className="text-[0.8125rem] text-[var(--text-muted)] tabular-nums">
        汇总 {formatYuan(amount)} 元
      </span>
      <span className="text-[0.8125rem] font-semibold text-[var(--accent)] tabular-nums">
        {percentage}
      </span>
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
        amount={amount}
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
 * 草稿恢复提示条：不打断录入的信息提示 + 「清空重填」入口。
 * 清空属破坏性操作，确认弹窗由页面层的 onClearDraft 负责。
 */
function DraftRestoredBanner({
  itemCount,
  onClear,
}: {
  itemCount: number;
  onClear: () => void;
}) {
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2 px-3 rounded-lg bg-[var(--bg-sidebar-hover)] border border-[var(--border-subtle)]"
    >
      <span className="text-[0.8125rem] text-[var(--text-secondary)]">
        已恢复上次录入（共 {itemCount} 项）
      </span>
      <button
        type="button"
        className="m-0 p-0 bg-transparent border-none text-[0.8125rem] font-medium text-[var(--accent)] cursor-pointer hover:underline"
        onClick={onClear}
      >
        清空重填
      </button>
    </div>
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
  draftRestored,
  restoredItemCount,
  onClearDraft,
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
  const allocatedPct = useMemo(() => {
    if (totalForDisplay <= 0) return '0.00%';
    return `${((allocated / totalForDisplay) * 100).toFixed(2)}%`;
  }, [allocated, totalForDisplay]);
  const autoTotal =
    totalInvestment == null && allocated > 0;

  const defaultOpenKeys = useMemo(() => collectAllPaths(POSITION_CATEGORY_TREE), []);

  return (
    <section
      className="mb-6 py-4 px-4 sm:py-5 sm:px-6 bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl"
      aria-label="持仓配置"
    >
      <header className="mb-5 pr-12 sm:pr-0">
        <h1 className="font-[var(--font-display)] text-lg sm:text-[1.25rem] font-semibold text-[var(--text-primary)] m-0 mb-1">
          {SUNBURST_TOOL_LABEL}
        </h1>
      </header>

      {draftRestored && (
        <DraftRestoredBanner itemCount={restoredItemCount} onClear={onClearDraft} />
      )}

      <div className="flex flex-wrap items-end gap-4 mb-4">
        <div className="flex flex-col gap-1.5">
          <label className="flex items-center gap-1 text-[0.8125rem] font-semibold text-[var(--text-secondary)]">
            总投资额
            <HelpTooltip
              title="留空时按已填持仓的合计作为总额作图，占比按已填金额自归一；填写后，总额减去已填持仓的未分配部分将以「现金」类目计入图表。"
              className="ml-0.5"
            />
          </label>
          <YuanInput
            value={totalInvestment}
            onChange={onTotalInvestmentChange}
            placeholder="请输入总投资额"
          />
        </div>
        <div className="text-[0.8125rem] text-[var(--text-muted)] tabular-nums">
          已分配：{formatYuan(allocated)} 元（{allocatedPct}）
          <span className="mx-2">·</span>
          未分配：{formatYuan(unallocated)} 元
          {autoTotal ? (
            <span className="ml-2 text-[var(--text-secondary)]">
              （未填总额，将按持仓合计作图）
            </span>
          ) : null}
        </div>
      </div>

      <WarningsDisclosure warnings={warnings} />

      <div className="pt-4 border-t border-[var(--border-subtle)]">
        <p className="m-0 mb-3 text-[0.8125rem] font-semibold text-[var(--text-secondary)]">
          持仓配置（点击分支可折叠）
        </p>
        <Collapse
          defaultActiveKey={defaultOpenKeys}
          bordered={false}
          className="sunburst-root-collapse bg-transparent"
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
                <div className="flex flex-col gap-0 pl-2">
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
    </section>
  );
}
