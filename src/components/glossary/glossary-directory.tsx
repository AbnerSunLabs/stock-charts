import Link from 'next/link';

import { GLOSSARY_TERMS, type GlossaryTerm } from '@/lib/glossary/catalog';

/** 环比二阶导词条右侧曲率分叉预览图（与首页 mini SVG 同源几何语言）。 */
function SecondDerivativePlate() {
  return (
    <div className="glossary-specimen-plate" aria-hidden="true">
      <div className="glossary-plate-caption">
        <span>图 01 · 同样下跌，曲率分叉</span>
        <span>f&apos;&apos;(t)</span>
      </div>
      <svg className="glossary-plate-svg" viewBox="0 0 320 170">
        <defs>
          <linearGradient id="glossaryIndigoWash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1="16"
          y1="26"
          x2="304"
          y2="26"
          stroke="#d0d3e2"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <text x="18" y="19" fontSize="10.5" fill="#717691">
          上期起点
        </text>
        <path
          d="M 28 34 C 66 56, 94 74, 126 90"
          fill="none"
          stroke="#9ca1ba"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <path
          d="M 126 90 C 176 106, 224 102, 286 94 L 286 142 L 126 142 Z"
          fill="url(#glossaryIndigoWash)"
        />
        <path
          d="M 126 90 C 176 106, 224 102, 286 94"
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M 126 90 C 174 110, 226 124, 286 142"
          fill="none"
          stroke="#04824d"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="126" cy="90" r="4" fill="#fff" stroke="#474c68" strokeWidth="2" />
        <circle cx="286" cy="94" r="5" fill="#4f46e5" stroke="#fff" strokeWidth="2" />
        <circle cx="286" cy="142" r="4.5" fill="#04824d" stroke="#fff" strokeWidth="2" />
        <text x="206" y="83" fontSize="11" fontWeight="600" fill="#4338ca">
          跌幅收窄 (+5%)
        </text>
        <text x="176" y="160" fontSize="11" fontWeight="600" fill="#04824d">
          跌幅加速 (−5%)
        </text>
      </svg>
      <div className="glossary-plate-legend">
        <span className="glossary-legend-item">
          <i className="glossary-legend-dot" style={{ background: '#4f46e5' }} />
          二阶导 &gt; 0 · 边际改善
        </span>
        <span className="glossary-legend-item">
          <i className="glossary-legend-dot" style={{ background: '#04824d' }} />
          二阶导 &lt; 0 · 边际恶化
        </span>
      </div>
    </div>
  );
}

/** 一级目录里的单张词条横卡，点击进入二级具体解释页。 */
function GlossarySpecimenCard({ term }: { term: GlossaryTerm }) {
  return (
    <Link href={`/view/glossary/${term.slug}`} className="glossary-specimen-card">
      <div className="glossary-specimen-copy">
        <div>
          <div className="glossary-specimen-index">
            <span className="glossary-specimen-num">{term.order}</span>
            <span className="glossary-specimen-sep" aria-hidden="true" />
            <span>{term.category}</span>
          </div>
          <div className="glossary-specimen-body">
            <h2>{term.title}</h2>
            <p className="glossary-specimen-lead">{term.summary}</p>
          </div>
        </div>
        <div className="glossary-specimen-footer">
          <span className="glossary-specimen-keys">{term.keywords.join(' · ')}</span>
          <span className="glossary-specimen-go">
            进入图解
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </span>
        </div>
      </div>
      <SecondDerivativePlate />
    </Link>
  );
}

/**
 * 术语扫盲一级目录页：展示已收录术语列表，点击进入对应的二级详解页。
 */
export function GlossaryDirectory() {
  return (
    <div className="glossary-page">
      <header className="glossary-masthead">
        <h1 className="glossary-title">
          <strong>术语扫盲</strong>
          <span>，把行话拆成尺子。</span>
        </h1>
        <p className="glossary-note">
          点开一条术语，看清它背后的直觉与实盘用法，少被情绪带偏节奏。
        </p>
      </header>

      <section className="glossary-list" aria-label="术语目录">
        {GLOSSARY_TERMS.map((term) => (
          <GlossarySpecimenCard key={term.slug} term={term} />
        ))}
      </section>
    </div>
  );
}
