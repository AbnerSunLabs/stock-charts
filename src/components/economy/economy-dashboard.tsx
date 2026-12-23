'use client';

import { ECONOMY_SOURCE_LINKS } from '@/lib/economy/macro-dataset';

import { BondYieldSection } from './bond-yield-section';
import { CreditAndDemandSection } from './credit-and-demand-section';
import './economy.css';

const SHORTCUT_ITEMS: readonly { id: string; label: string }[] = [
  { id: 'bondYieldHeading', label: '10 年期国债收益率' },
  { id: 'spreadHeading', label: '中美 10 年期利差' },
  { id: 'tsfHeading', label: '社融分部门增量' },
  { id: 'm1m2Heading', label: 'M1 与 M2 剪刀差' },
  { id: 'retailHeading', label: '社零当月同比' },
  { id: 'faiHeading', label: '固定资产投资同比' },
  { id: 'youthUnemploymentHeading', label: '全球青年失业率' },
];

/** 宏观经济观察看板：涵盖国债收益率与利差、社融三部门增量、M1/M2 剪刀差、消费、固投与青年失业率七张核心图。 */
export function EconomyDashboard() {
  return (
    <div className="eco-shell">
      <header className="eco-header">
        <div>
          <h1 className="eco-title">宏观经济观察</h1>
          <p className="eco-subtitle">
            从国债收益率与中美利差，到社融分部门、M1/M2 剪刀差、消费投资与青年失业率，一层层看清宏观冷暖。
          </p>
        </div>
        <nav className="eco-shortcuts" aria-label="本页图表快捷入口">
          {SHORTCUT_ITEMS.map((item) => (
            <a key={item.id} href={`#${item.id}`} className="eco-shortcut-btn">
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <BondYieldSection />
      <CreditAndDemandSection />

      <footer className="eco-surface" id="economySources">
        <h2 className="eco-section-title">数据来源</h2>
        <nav className="eco-sources-nav" aria-label="数据来源">
          {ECONOMY_SOURCE_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="eco-source-link"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </footer>
    </div>
  );
}
