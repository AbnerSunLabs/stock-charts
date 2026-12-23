import type { Metadata } from 'next';

import { EconomyDashboard } from '@/components/economy/economy-dashboard';

export const metadata: Metadata = {
  title: '经济观察',
  description:
    '从三国 10 年期国债收益率与中美利差，到社融分部门增量、M1/M2 剪刀差、消费、固定资产投资与全球主要经济体青年失业率，一站式观察宏观经济信号。',
};

export default function EconomyPage() {
  return <EconomyDashboard />;
}
