'use client';

import { useEffect, useState } from 'react';
import { App, Form, Input, Modal } from 'antd';
import type { FormInstance } from 'antd';
import { describeError } from '@/lib/describe-error';
import type { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import type { FamilyMember } from '@/types/family-finance';

interface FamilyMemberRenameModalProps {
  open: boolean;
  /** 待改名的成员；open 为 false 时可为 null */
  member: FamilyMember | null;
  repo: FamilyFinanceRepository;
  onCancel: () => void;
  /** 改名成功后的回调（用于静默刷新成员列表）。 */
  onRenamed: () => Promise<void> | void;
}

interface RenameFormValues {
  name: string;
}

/**
 * 成员改名弹窗：受控表单（必填 + 全空格拦截），提交 loading、
 * 失败 message.error(describeError)、成功后才关闭——
 * 替代旧版 modal.confirm 内嵌非受控 Input（Enter 绕过校验可写入空名、失败无反馈）。
 */
export function FamilyMemberRenameModal({
  open,
  member,
  repo,
  onCancel,
  onRenamed,
}: FamilyMemberRenameModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<RenameFormValues>();
  const [saving, setSaving] = useState(false);

  // 打开时回填当前姓名；关闭即重置，避免上一位成员的名字残留到下一次打开
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ name: member?.name ?? '' });
  }, [open, member, form]);

  const submit = async (): Promise<void> => {
    if (saving || member == null) return;
    let values: RenameFormValues;
    try {
      values = await form.validateFields();
    } catch {
      // 校验失败：字段下方已有红字提示，保持弹窗打开
      return;
    }
    setSaving(true);
    try {
      await repo.renameMember(member.id, values.name.trim());
      message.success('已更新姓名');
      onCancel();
      await onRenamed();
    } catch (e) {
      // 失败保持弹窗打开便于重试；英/空名等技术性错误统一中文兜底
      message.error(describeError(e, '改名失败，请重试'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <RenameModalBody
      open={open}
      saving={saving}
      title={member ? `成员改名：「${member.name}」` : '成员改名'}
      form={form}
      onSubmit={() => void submit()}
      onCancel={() => {
        if (!saving) onCancel();
      }}
    />
  );
}

/** 弹窗外壳 + 表单体：独立展示组件，保持主组件不超过 50 行。 */
function RenameModalBody({
  open,
  saving,
  title,
  form,
  onSubmit,
  onCancel,
}: {
  open: boolean;
  saving: boolean;
  title: string;
  form: FormInstance<RenameFormValues>;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      open={open}
      onOk={onSubmit}
      onCancel={onCancel}
      confirmLoading={saving}
      okButtonProps={{ disabled: saving }}
      okText={saving ? '保存中…' : '保存'}
      cancelText="取消"
      destroyOnHidden
    >
      <Form form={form} layout="vertical" className="mt-2" onFinish={onSubmit}>
        <Form.Item
          name="name"
          label="新成员姓名"
          rules={[
            // whitespace：全空格视同未填，拦截写入空名
            { required: true, whitespace: true, message: '请输入名称' },
          ]}
        >
          <Input placeholder="输入新的成员姓名" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
