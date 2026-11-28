import { Alert, Button } from 'antd';

/**
 * 首页「打开家账」被白名单拒绝时的如实提示：
 * 说明真实原因（邮箱未授权访问家庭账本）并给出下一步指引，
 * 不再静默登出、也不再弹只有通用文案的登录窗；换账号入口由用户点击触发。
 */
export function FamilyDeniedAlert({
  onClose,
  onSwitchAccount,
}: {
  onClose: () => void;
  onSwitchAccount: () => void;
}) {
  return (
    <Alert
      className="motion-enter--card"
      type="error"
      showIcon
      closable
      message="当前 GitHub 账号无家庭财务访问权限"
      description="你的邮箱未授权访问家庭账本。请联系管理员将你的 GitHub 邮箱加入白名单后再试；如需改用其他账号，可点「换账号登录」。"
      action={
        <Button size="small" onClick={onSwitchAccount}>
          换账号登录
        </Button>
      }
      afterClose={onClose}
    />
  );
}
