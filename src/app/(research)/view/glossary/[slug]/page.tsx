import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { SecondDerivativeArticle } from '@/components/glossary/second-derivative-article';
import { GLOSSARY_TERMS, findGlossaryTerm } from '@/lib/glossary/catalog';

interface GlossaryTermPageProps {
  params: { slug: string };
}

/** 仅允许已收录词条，未知路径直接返回 HTTP 404。 */
export const dynamicParams = false;

/** 预生成所有已收录术语的二级详情路由。 */
export function generateStaticParams(): Array<{ slug: string }> {
  return GLOSSARY_TERMS.map((term) => ({ slug: term.slug }));
}

/** 按当前词条动态生成二级页标题与描述。 */
export function generateMetadata({ params }: GlossaryTermPageProps): Metadata {
  const term = findGlossaryTerm(params.slug);
  if (!term) {
    return { title: '术语未找到' };
  }
  return {
    title: `${term.title} · 术语扫盲`,
    description: term.description,
  };
}

/**
 * 术语扫盲二级详情页：按 slug 渲染对应词条的图解与互动试算。
 */
export default function GlossaryTermPage({ params }: GlossaryTermPageProps) {
  const term = findGlossaryTerm(params.slug);
  if (!term) {
    notFound();
  }
  return <SecondDerivativeArticle term={term} />;
}
