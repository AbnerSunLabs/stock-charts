'use client';

import { Alert, Button } from 'antd';

interface ResourceLoadNoticeProps {
  message: string;
  description: string;
  loading?: boolean;
  onReload?: () => void;
}

/** 读失败留在原位，直到用户点「重新加载」。不用几秒后消失的 message。 */
export function ResourceLoadNotice({
  message,
  description,
  loading,
  onReload,
}: ResourceLoadNoticeProps) {
  return (
    <Alert
      type="error"
      showIcon
      message={message}
      description={description}
      action={
        onReload ? (
          <Button
            size="small"
            loading={loading}
            onClick={() => {
              onReload();
            }}
          >
            重新加载
          </Button>
        ) : undefined
      }
    />
  );
}
