import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { EssayRail } from '@/components/index-levels/index-essay-rail';
import type { IndexEssay } from '@/lib/index-levels/index-essays';

/**
 * 副标题必须如实：唯一配置长文贴文的指数（中证A500）没有点位下贴文，
 * 不得声称「单句观点已归入点位下方」。
 */
const ESSAY: IndexEssay = {
  id: 'e1',
  date: '2026-11-06',
  postId: 95497,
  paragraphs: ['正文段落'],
};

describe('「E大怎么说」抽屉文案', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    container.className = 'index-levels';
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root.render(createElement(EssayRail, { essays: [ESSAY], open: true, onClose: () => {} })),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('副标题只陈述篇数，不再声称单句观点已归入点位下方', () => {
    const subtitle = container.querySelector('.essay-head p')?.textContent ?? '';
    expect(subtitle).toContain('共 1 篇');
    expect(subtitle).not.toContain('单句观点');
    expect(subtitle).not.toContain('点位下方');
  });

  it('贴文日期与页头同屏统一为斜杠 YYYY/MM/DD', () => {
    expect(container.querySelector('.utter time')?.textContent).toBe('2026/11/06');
  });
});
