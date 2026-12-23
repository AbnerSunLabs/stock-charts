import type { Metadata } from 'next';

import { EconomyDashboard } from '@/components/economy/economy-dashboard';

export const metadata: Metadata = {
  title: '经济观察',
  description:
    '按资金价格（国债收益率与中美利差）、货币信用（M1/M2 剪刀差与社融分部门）、实体需求（固投与社零）到居民就业（青年失业率）四层传导链观察宏观信号。',
};

export default function EconomyPage() {
  return <EconomyDashboard />;
}
