/** 术语扫盲词条定义。一级目录与二级详情共用此数据源，避免文案分叉。 */
export interface GlossaryTerm {
  /** 路由片段，对应 `/view/glossary/<slug>` */
  slug: string;
  /** 目录展示编号（如 `01`） */
  order: string;
  /** 词条归属主题 */
  category: string;
  /** 词条标题 */
  title: string;
  /** 一级列表页一句话概括 */
  summary: string;
  /** 底部关键词提示 */
  keywords: readonly string[];
  /** 二级页开篇主标题重字部分 */
  headlineStrong: string;
  /** 二级页开篇主标题轻字部分 */
  headlineSoft: string;
  /** SEO / 页面描述 */
  description: string;
}

/** 术语扫盲收录清单，顺序即一级目录展示顺序。 */
export const GLOSSARY_TERMS: readonly GlossaryTerm[] = [
  {
    slug: 'second-derivative',
    order: '01',
    category: '趋势与边际变化',
    title: '周/月环比与环比二阶导',
    summary:
      '环比看车速，二阶导看踩油门还是踩刹车。分清“跌幅收窄”和“跌幅加速”，用客观分数取代“看两篇自媒体就觉得要涨或要崩”的错觉。',
    keywords: ['跌幅收窄', '跌幅加速', '四象限客观打分'],
    headlineStrong: '环比看车速，',
    headlineSoft: '二阶导看刹车。',
    description:
      '用周/月环比与环比二阶导区分跌幅收窄与加速下跌，四象限客观打分，避免被情绪带偏。',
  },
];

/**
 * 按路由 slug 查找对应术语词条。
 */
export function findGlossaryTerm(slug: string): GlossaryTerm | undefined {
  return GLOSSARY_TERMS.find((term) => term.slug === slug);
}
