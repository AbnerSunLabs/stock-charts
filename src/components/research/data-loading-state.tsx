'use client';

import { Spin } from 'antd';

/** 看板统一数据加载提示（楼市观察与经济观察共用）。 */
export function DataLoadingState() {
  return (
    <div
      className="flex min-h-[56vh] w-full items-center justify-center py-16"
      role="status"
      aria-live="polite"
    >
      <Spin size="large" tip="数据正在加载中">
        <div className="h-24 w-64" aria-hidden />
      </Spin>
    </div>
  );
}
