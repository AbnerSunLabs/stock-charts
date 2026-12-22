import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: '楼市观察',
  description: '全国财政收支、70 城与 16 城房价走势、西安二手住宅网签、LPR、住宅用地出让及小区真实成交记录。',
};

export default function RealEstateLayout({ children }: { children: ReactNode }) {
  return children;
}
