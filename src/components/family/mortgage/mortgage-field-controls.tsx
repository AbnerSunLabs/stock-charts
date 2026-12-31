'use client';

import dayjs, { type Dayjs } from 'dayjs';
import { Input, InputNumber } from 'antd';
import { HelpTooltip } from '@/components/shared/help-tooltip';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { MASKED_AMOUNT } from '@/lib/family-finance/format';

/** 表单字段标题（支持红色必填星号与白底问号 Tooltip）。 */
export function MortgageFieldLabel({
  label,
  required = false,
  tooltip,
  htmlFor,
}: {
  label: string;
  required?: boolean;
  tooltip?: string;
  htmlFor?: string;
}) {
  return (
    <label className="mortgage-field-label" htmlFor={htmlFor}>
      {required ? (
        <span className="mortgage-field-req" aria-hidden="true">
          *
        </span>
      ) : null}
      <span>{label}</span>
      {tooltip ? <HelpTooltip title={tooltip} placement="top" /> : null}
    </label>
  );
}

/**
 * 跟随全局金额显隐状态的金额输入框。
 * 隐藏态下渲染只读的 `****` 输入框（DOM 中不暴露真实数值），
 * 校验错误独立于显隐状态展示。
 */
export function MaskedAmountInput({
  id,
  value,
  onChange,
  min,
  max,
  step = 1,
  precision,
  suffix,
  placeholder,
  ariaLabel,
  status,
  disabled = false,
  testId,
}: {
  id?: string;
  value: number | null;
  onChange: (next: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  suffix?: string;
  placeholder?: string;
  ariaLabel?: string;
  status?: 'error' | 'warning';
  disabled?: boolean;
  testId?: string;
}) {
  const amountsVisible = useFamilyAmountVisibility();

  if (!amountsVisible) {
    return (
      <Input
        id={id}
        data-testid={testId}
        value={MASKED_AMOUNT}
        readOnly
        disabled={disabled}
        status={status}
        suffix={suffix ? <span className="text-xs text-slate-400">{suffix}</span> : undefined}
        aria-label={ariaLabel}
        className="w-full font-mono tabular-nums"
      />
    );
  }

  return (
    <InputNumber
      id={id}
      data-testid={testId}
      value={value}
      onChange={val => onChange(typeof val === 'number' && Number.isFinite(val) ? val : null)}
      min={min}
      max={max}
      step={step}
      precision={precision}
      suffix={suffix ? <span className="text-xs text-slate-400">{suffix}</span> : undefined}
      placeholder={placeholder}
      aria-label={ariaLabel}
      status={status}
      disabled={disabled}
      controls={false}
      className="w-full tabular-nums"
    />
  );
}

/** 将 YYYY-MM-DD 或 YYYY-MM 字符串转为合法 Dayjs 对象，空值返回 null。 */
export function parseDayjsValue(value: string): Dayjs | null {
  if (!value) return null;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed : null;
}

/** 按万元格式展示金额（隐藏态统一返回 ****）。 */
export function formatWanText(yuan: number, visible: boolean): string {
  if (!visible) return MASKED_AMOUNT;
  const wan = yuan / 10000;
  return `${wan.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}万`;
}
