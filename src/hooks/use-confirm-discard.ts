'use client';

import { CONFIRM_Z_INDEX } from '@/lib/layer-z-index';
import { App } from 'antd';
import { useCallback } from 'react';

export interface ConfirmDiscardRequest {
  /** 用户改过才拦截；没改过直接关闭 */
  isDirty: () => boolean;
  onDiscard: () => void;
}

/**
 * 遮罩、Esc、关闭按钮和「取消」共用这一条：没改过直接关，改过先确认。
 * 点遮罩或 Esc 并不是用户要丢掉刚填的内容，所以确认按钮标红且不作为默认按钮。
 * 返回值必须消费，否则 onOk 抛错会冒泡成 unhandledrejection。
 */
export function useConfirmDiscard(): (request: ConfirmDiscardRequest) => void {
  const { modal } = App.useApp();

  return useCallback(
    request => {
      if (!request.isDirty()) {
        request.onDiscard();
        return;
      }
      void modal
        .confirm({
          title: '放弃未保存的修改？',
          content: '已填写的内容会丢失。',
          okText: '放弃修改',
          // 留下继续改，不用「取消」：规范第二节第 7 条
          cancelText: '继续编辑',
          okButtonProps: { danger: true },
          autoFocusButton: null,
          zIndex: CONFIRM_Z_INDEX,
          onOk: () => {
            request.onDiscard();
          },
        })
        .then(() => undefined, () => undefined);
    },
    [modal]
  );
}
