import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: '楼市观察',
  description:
    '全国财政收支、开发投资、居民杠杆率、中美偿债率与居民新增贷款，叠加 70 城二手住宅走势、西安网签、LPR、住宅用地出让及小区真实成交记录。',
};

export default function RealEstateLayout({ children }: { children: ReactNode }) {
  return children;
}
