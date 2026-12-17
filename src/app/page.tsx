import type { Metadata } from 'next';
import { HomeFinalB } from '@/components/home/home-final-b';
import './home-final-b.css';

export const metadata: Metadata = {
  description: '家里的账要清，手里的仓要稳。',
};

export default function HomePage() {
  return <HomeFinalB />;
}
