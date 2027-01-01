'use client';

import { HelpTooltip } from '@/components/shared/help-tooltip';
import { useConfirmDiscard } from '@/hooks/use-confirm-discard';
import { formatTradeAmount } from '@/lib/grid/format-grid-amount';
import type { GridStrategyTradeSide } from '@/types/grid-strategy-trade';
import { Button, DatePicker, Form, InputNumber, Modal, type FormInstance } from 'antd';
import dayjs, { type Dayjs } from '@/lib/antd-dayjs';
import { useEffect, useState } from 'react';

export interface GridTradeEntryDefaults {
  mode?: 'create' | 'edit';
  side: GridStrategyTradeSide;
  levelKey: string;
  price: number;
  qty: number;
  /** 编辑模式回填的成交日（YYYY-MM-DD）；省略时默认今天 */
  tradeDate?: string;
  /** 买入编辑时的最小合法股数（受后续卖出记录约束） */
  minQty?: number;
  /** 卖出时的最大合法股数 */
  maxSellQty?: number;
  priceDecimals: number;
}

export interface GridTradeEntryModalProps {
  open: boolean;
  loading?: boolean;
  defaults: GridTradeEntryDefaults | null;
  onCancel: () => void;
  /** 退场动画结束后回调：父层在此清空 defaults，保证 Modal 完整播完关闭动画 */
  afterClose: () => void;
  onSubmit: (values: {
    price: number;
    qty: number;
    tradeDate: string;
  }) => Promise<void>;
}

interface FormValues {
  price: number;
  qty: number;
  tradeDate: Dayjs;
}

const FULL_WIDTH = { width: '100%' } as const;

interface TradeEntryFieldsProps {
  form: FormInstance<FormValues>;
  defaults: GridTradeEntryDefaults;
  loading?: boolean;
  price: number | undefined;
  qty: number | undefined;
  onCancel: () => void;
  onSubmit: GridTradeEntryModalProps['onSubmit'];
}

function getModalTitle(defaults: GridTradeEntryDefaults | null): string {
  if (!defaults) return '记账';
  if (defaults.mode === 'edit') {
    return defaults.side === 'buy' ? '编辑买入' : '编辑卖出';
  }
  return defaults.side === 'buy' ? '记录买入' : '记录卖出';
}

function getQtyConstraintHint(defaults: GridTradeEntryDefaults): string | null {
  if (defaults.mode !== 'edit') return null;
  if (defaults.side === 'buy' && (defaults.minQty ?? 1) > 1) {
    const minText = (defaults.minQty ?? 1).toLocaleString('zh-CN');
    return `受后续卖出记录约束，该笔买入股数至少为 ${minText} 股`;
  }
  if (defaults.side === 'sell' && defaults.maxSellQty != null) {
    const maxText = defaults.maxSellQty.toLocaleString('zh-CN');
    return `受该档持仓约束，该笔卖出股数最多为 ${maxText} 股`;
  }
  return null;
}

const PRICE_RULES = [
  { required: true, message: '请输入成交价' },
  {
    validator: async (_: unknown, value: unknown) => {
      if (value == null) return;
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new Error('成交价须大于 0');
      }
    },
  },
];

function buildQtyRules(defaults: GridTradeEntryDefaults) {
  const minQty = defaults.minQty ?? 1;
  return [
    { required: true, message: '请输入股数' },
    {
      validator: async (_: unknown, value: unknown) => {
        if (value == null) return;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
          throw new Error('股数须为正整数');
        }
        if (defaults.side === 'buy' && minQty > 1 && value < minQty) {
          throw new Error(
            `受后续卖出记录约束，该笔买入股数不能少于 ${minQty.toLocaleString('zh-CN')} 股`
          );
        }
        if (
          defaults.side === 'sell' &&
          defaults.maxSellQty != null &&
          value > defaults.maxSellQty
        ) {
          throw new Error(
            `卖出股数不能超过该档当前持仓 ${defaults.maxSellQty.toLocaleString('zh-CN')} 股`
          );
        }
      },
    },
  ];
}

/**
 * 记账表单字段与页脚。
 */
function TradeEntryFields({
  form,
  defaults,
  loading,
  price,
  qty,
  onCancel,
  onSubmit,
}: TradeEntryFieldsProps) {
  const isEdit = defaults.mode === 'edit';
  const qtyHint = getQtyConstraintHint(defaults);
  const submitLabel = loading
    ? isEdit
      ? '保存中…'
      : '记录中…'
    : isEdit
      ? '保存'
      : defaults.side === 'buy'
        ? '记录买入'
        : '记录卖出';

  return (
    <Form
      form={form}
      layout="vertical"
      onFinish={async values => {
        await onSubmit({
          price: values.price,
          qty: values.qty,
          tradeDate: values.tradeDate.format('YYYY-MM-DD'),
        });
      }}
    >
      <div className="grid-trade-entry-modal__pair">
        <Form.Item name="price" label="成交价" rules={PRICE_RULES}>
          <InputNumber
            controls={false}
            min={0.0001}
            step={10 ** -defaults.priceDecimals}
            precision={defaults.priceDecimals}
            style={FULL_WIDTH}
          />
        </Form.Item>
        <Form.Item
          name="qty"
          label={
            qtyHint ? (
              <span className="inline-flex items-center gap-1">
                <span>股数</span>
                <HelpTooltip title={qtyHint} />
              </span>
            ) : (
              '股数'
            )
          }
          rules={buildQtyRules(defaults)}
        >
          <InputNumber
            controls={false}
            min={1}
            step={100}
            precision={0}
            style={FULL_WIDTH}
          />
        </Form.Item>
      </div>
      <Form.Item
        name="tradeDate"
        label="成交日"
        rules={[{ required: true, message: '请选择成交日' }]}
      >
        <DatePicker style={FULL_WIDTH} />
      </Form.Item>
      <div className="grid-trade-entry-modal__amount">
        <span>成交额</span>
        <span className="grid-trade-entry-modal__amount-value">
          {formatTradeAmount(price, qty)}
        </span>
      </div>
      <div className="grid-trade-entry-modal__footer">
        <Button disabled={loading} onClick={onCancel}>
          取消
        </Button>
        <Button type="primary" htmlType="submit" loading={loading}>
          {submitLabel}
        </Button>
      </div>
    </Form>
  );
}

/**
 * 档位买卖记账弹窗。open 布尔与 defaults 数据解耦：
 * 关闭只翻转 open，defaults 保留至 afterClose 再清空，杜绝 return null 斩断退场动画。
 */
export function GridTradeEntryModal({
  open,
  loading,
  defaults,
  onCancel,
  afterClose,
  onSubmit,
}: GridTradeEntryModalProps) {
  const [form] = Form.useForm<FormValues>();
  const requestDiscardClose = useConfirmDiscard();
  const price = Form.useWatch('price', form);
  const qty = Form.useWatch('qty', form);
  // 渲染期优先取当前 defaults、退场期（父层已清空）回落到上一次的值：
  // 既零陈旧帧，又让 Modal 有内容可播完退场动画
  const [lastDefaults, setLastDefaults] = useState(defaults);

  useEffect(() => {
    if (defaults) setLastDefaults(defaults);
  }, [defaults]);

  const shownDefaults = defaults ?? lastDefaults;

  const requestCancel = () => {
    if (loading) return;
    requestDiscardClose({
      isDirty: () => form.isFieldsTouched(),
      onDiscard: onCancel,
    });
  };

  useEffect(() => {
    if (!open || !defaults) return;
    form.resetFields();
    form.setFieldsValue({
      price: defaults.price,
      qty: defaults.qty,
      tradeDate: defaults.tradeDate ? dayjs(defaults.tradeDate) : dayjs(),
    });
  }, [open, defaults, form]);

  return (
    <Modal
      open={open}
      title={getModalTitle(shownDefaults)}
      onCancel={requestCancel}
      afterClose={afterClose}
      footer={null}
      destroyOnHidden
      width={400}
      centered
      closable={!loading}
      maskClosable={!loading}
      keyboard={!loading}
      wrapClassName="grid-trade-entry-modal"
    >
      {shownDefaults ? (
        <TradeEntryFields
          form={form}
          defaults={shownDefaults}
          loading={loading}
          price={price}
          qty={qty}
          onCancel={requestCancel}
          onSubmit={onSubmit}
        />
      ) : null}
    </Modal>
  );
}
