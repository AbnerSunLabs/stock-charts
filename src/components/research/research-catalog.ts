/** 投研工具目录。侧栏按此列出，避免文案分叉。 */
export interface ResearchTool {
  href: string;
  label: string;
  category: string;
  description: string;
  detail: string;
  chart: 'sunburst' | 'grid' | 'levels' | 'glossary' | 'real-estate' | 'economy';
  alt: string;
}

/** 现有六项投研工具，顺序即侧栏顺序。 */
export const RESEARCH_TOOLS: readonly ResearchTool[] = [
  {
    href: '/view/sunburst',
    label: '资产配置',
    category: '看配置',
    description: '各类持仓填上金额，钱放在哪儿，一张图看占比。',
    detail: 'A 股 · 海外成熟 · 海外新兴',
    chart: 'sunburst',
    alt: 'A 股、海外成熟和海外新兴的资产占比旭日图',
  },
  {
    href: '/view/grid',
    label: '网格策略',
    category: '定规矩',
    description: '价位和金额先写好。跌了照表买，涨了照表卖。',
    detail: '小网 · 中网 · 大网',
    chart: 'grid',
    alt: '网格交易档位与买卖交点',
  },
  {
    href: '/view/index-levels',
    label: '点位跟踪',
    category: '等时机',
    description: '记下想要的点位，每天拿收盘价对一遍，到了再动手。',
    detail: '收盘对照 · 市盈率分位',
    chart: 'levels',
    alt: '指数走势与买入、卖出点位',
  },
  {
    href: '/view/real-estate',
    label: '楼市观察',
    category: '看楼市',
    description: '从全国财政收支、楼市宏观与 70 城走势，到西安网签土拍与小区成交，一层层看清市场冷暖。',
    detail: '财政收支 · 楼市宏观 · 70 城走势',
    chart: 'real-estate',
    alt: '全国财政收支、开发投资、居民杠杆率、中美偿债率、70 城二手住宅走势与西安网签土拍统计',
  },
  {
    href: '/view/economy',
    label: '经济观察',
    category: '看宏观',
    description: '从国债收益率与中美利差，到社融分部门、M1/M2 剪刀差、消费投资与青年失业率，一层层看清宏观冷暖。',
    detail: '国债利率 · 社融 M1/M2 · 就业消费',
    chart: 'economy',
    alt: '三国 10 年期国债收益率、中美利差、社融分部门、M1/M2 剪刀差、社零、固定资产投资与全球青年失业率走势',
  },
  {
    href: '/view/glossary',
    label: '术语扫盲',
    category: '认指标',
    description: '把容易引发情绪误判的专业词拆成直觉与实盘用法。',
    detail: '环比二阶导 · 四象限打分',
    chart: 'glossary',
    alt: '投研术语图解与曲率分叉示意',
  },
];

/** 首页和旧的工具一览地址进入的第一件工具。 */
export const RESEARCH_ENTRY_HREF = RESEARCH_TOOLS[0].href;

/**
 * 按当前路径选出侧栏高亮项。
 * 对不上任何工具时不点亮菜单。
 */
export function resolveResearchMenuKey(pathname: string): string {
  const tool = RESEARCH_TOOLS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return tool?.href ?? '';
}
