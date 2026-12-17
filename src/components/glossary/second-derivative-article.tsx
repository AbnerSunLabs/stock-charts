import Link from 'next/link';

import { SecondDerivativeLab } from '@/components/glossary/second-derivative-lab';
import type { GlossaryTerm } from '@/lib/glossary/catalog';

/** 三阶直觉拆解条：位置 -> 车速 -> 油门/刹车。 */
function ThreeOrderStrip() {
  return (
    <section className="glossary-order-strip" aria-label="三阶直觉拆解">
      <div className="glossary-order-col">
        <div className="glossary-order-head">
          <span className="glossary-order-rank">0 阶 · 原始数据</span>
          <span className="glossary-order-metaphor">位置</span>
        </div>
        <h2>当前绝对值</h2>
        <div className="glossary-order-formula">本期数值</div>
        <p>代表你现在停在哪儿，比如最新收盘价、成交量、社融或行业当周销量。</p>
      </div>

      <div className="glossary-order-col">
        <div className="glossary-order-head">
          <span className="glossary-order-rank">1 阶 · 周 / 月环比</span>
          <span className="glossary-order-metaphor">车速</span>
        </div>
        <h2>环比变化率</h2>
        <div className="glossary-order-formula">(本期 − 上期) / 上期</div>
        <p>这期比上期变了多少（如 −3%）。正数代表往前开，负数代表在倒车。</p>
      </div>

      <div className="glossary-order-col is-key">
        <div className="glossary-order-head">
          <span className="glossary-order-rank">2 阶 · 环比的变化量</span>
          <span className="glossary-order-metaphor">油门 / 刹车</span>
        </div>
        <h2>环比二阶导</h2>
        <div className="glossary-order-formula">本期环比 − 上期环比</div>
        <p>衡量方向背后的劲头：正数说明边际在变好（加速涨或跌不动了），负数说明边际在变差。</p>
      </div>
    </section>
  );
}

/** 同为下跌双联对比：跌幅收窄 vs 跌幅加速。 */
function DownsideDiptych() {
  return (
    <section className="glossary-section-block" aria-label="同为下跌的两种状态对比">
      <div className="glossary-section-header">
        <h2>同样是“下跌”，为什么打分天差地别？</h2>
        <p>自媒体在两种场景下都会写“又跌了”，但二阶导一正一负，性质截然相反</p>
      </div>

      <div className="glossary-diptych">
        <div className="glossary-case-sheet is-improve">
          <div className="glossary-case-top">
            <span className="glossary-case-kicker">场景 A · 倒车，但踩了刹车</span>
            <span className="glossary-case-delta gl-num-indigo">+5%</span>
          </div>
          <div className="glossary-case-math">
            <span>
              上周 <strong className="gl-num-down">−8%</strong>
            </span>
            <span>→</span>
            <span>
              本周 <strong className="gl-num-down">−3%</strong>
            </span>
            <span>→</span>
            <span>
              二阶导 <strong className="gl-num-indigo">+5%（为正）</strong>
            </span>
          </div>
          <h3>跌幅收窄：边际改善</h3>
          <p>
            虽然绝对数字还在往下走，但杀跌动能在明显衰竭。当市场预期最悲观、鬼故事满天飞时，往往正是赔率开始改善的左侧观察窗口。
          </p>
        </div>

        <div className="glossary-case-sheet is-worsen">
          <div className="glossary-case-top">
            <span className="glossary-case-kicker">场景 B · 倒车，且猛踩油门</span>
            <span className="glossary-case-delta gl-num-down">−5%</span>
          </div>
          <div className="glossary-case-math">
            <span>
              上周 <strong className="gl-num-down">−3%</strong>
            </span>
            <span>→</span>
            <span>
              本周 <strong className="gl-num-down">−8%</strong>
            </span>
            <span>→</span>
            <span>
              二阶导 <strong className="gl-num-down">−5%（为负）</strong>
            </span>
          </div>
          <h3>跌幅加速：边际恶化</h3>
          <p>
            不仅在跌，而且越跌越快，说明抛压和恐慌仍在扩散。这种状态下主观觉得“跌这么多了该反弹了吧”去伸手抄底，最容易接在半山腰。
          </p>
        </div>
      </div>
    </section>
  );
}

/** 底部双栏：防情绪化误判与 3 周平滑提醒。 */
function EditorialClosing() {
  return (
    <section className="glossary-closing" aria-label="防误判原理与实操建议">
      <div className="glossary-closing-points">
        <h2>为什么它能专治“看自媒体情绪化误判”？</h2>
        <div className="glossary-point-row">
          <div className="glossary-point-label">底部防割肉</div>
          <p className="glossary-point-text">
            自媒体叙事大多停留在零阶（点位高低）和一阶（今天涨跌），但金融市场定价的核心往往是
            <strong>边际变化</strong>。预期极度悲观时，只要出现
            <strong>“没那么差了”（环比仍为负，但二阶导转正）</strong>
            ，资产往往就会提前见底——听信“数据还是负增长、要崩”就会割在地板上。
          </p>
        </div>
        <div className="glossary-point-row">
          <div className="glossary-point-label">顶部防追高</div>
          <p className="glossary-point-text">
            市场极度亢奋时，<strong>“涨不动了”（环比为正，但二阶导连续转负）</strong>
            往往先于价格见顶。此时听信“再创新高、牛市主升”冲进去，很容易接最后一棒。
          </p>
        </div>
      </div>

      <aside className="glossary-field-note">
        <div className="glossary-field-note-kicker">实操小贴士</div>
        <h3>先做平滑，再算二阶导</h3>
        <p>
          单周或单月的二阶导容易受偶发噪音干扰，比如节假日错位或单日情绪脉冲。真正拿来做客观打分时，建议先对原始数据或环比做一次平滑——例如用
          <strong> 3 周移动平均的环比</strong> 去算二阶导，信号会稳健得多。
        </p>
      </aside>
    </section>
  );
}

/**
 * 「周/月环比与环比二阶导」二级详解页。
 */
export function SecondDerivativeArticle({ term }: { term: GlossaryTerm }) {
  return (
    <article className="glossary-page">
      <div className="glossary-article-topbar">
        <Link href="/view/glossary" className="glossary-back-link">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H5" />
            <path d="m11 18-6-6 6-6" />
          </svg>
          返回术语扫盲
        </Link>
        <span className="glossary-article-ref">
          词条 {term.order} · {term.category}
        </span>
      </div>

      <header className="glossary-article-hero">
        <div>
          <div className="glossary-article-eyebrow">{term.title}</div>
          <h1 className="glossary-article-title">
            <strong>{term.headlineStrong}</strong>
            <span>{term.headlineSoft}</span>
          </h1>
        </div>
        <p className="glossary-article-oneliner">
          <strong>环比</strong>只回答“现在在涨还是在跌”；
          <strong>环比二阶导</strong>
          （本期环比 − 上期环比）回答“这股涨跌的劲头，是在加速放大，还是在踩刹车衰竭”。
        </p>
      </header>

      <ThreeOrderStrip />

      <section className="glossary-section-block" aria-label="四象限客观打分交互实验台">
        <div className="glossary-section-header">
          <h2>实战四象限：拖动数字或点选象限</h2>
          <p>左侧看三期走势怎么弯折，右侧看坐标圆点落在哪个客观分区</p>
        </div>
        <SecondDerivativeLab />
      </section>

      <DownsideDiptych />
      <EditorialClosing />
    </article>
  );
}
