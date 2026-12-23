import {
  RESEARCH_TOOLS,
  resolveResearchMenuKey,
} from '@/components/research/research-catalog';

describe('RESEARCH_TOOLS 菜单文案', () => {
  it('菜单项统一使用四字文案', () => {
    expect(RESEARCH_TOOLS.map((tool) => tool.label)).toEqual([
      '资产配置',
      '网格策略',
      '点位跟踪',
      '楼市观察',
      '经济观察',
      '术语扫盲',
    ]);
    for (const tool of RESEARCH_TOOLS) {
      expect(Array.from(tool.label)).toHaveLength(4);
    }
  });
});

describe('resolveResearchMenuKey', () => {
  it('工具详情高亮对应菜单', () => {
    expect(resolveResearchMenuKey('/view/sunburst')).toBe('/view/sunburst');
    expect(resolveResearchMenuKey('/view/grid')).toBe('/view/grid');
    expect(resolveResearchMenuKey('/view/index-levels')).toBe('/view/index-levels');
    expect(resolveResearchMenuKey('/view/glossary')).toBe('/view/glossary');
    expect(resolveResearchMenuKey('/view/real-estate')).toBe('/view/real-estate');
    expect(resolveResearchMenuKey('/view/economy')).toBe('/view/economy');
  });

  it('工具子路径仍高亮该工具', () => {
    expect(resolveResearchMenuKey('/view/sunburst/opengraph-image')).toBe('/view/sunburst');
    expect(resolveResearchMenuKey('/view/glossary/second-derivative')).toBe('/view/glossary');
  });

  it('一览页和未知路径不点亮菜单', () => {
    expect(resolveResearchMenuKey('/view/tools')).toBe('');
    expect(resolveResearchMenuKey('/view/tools/extra')).toBe('');
  });

  it('前缀相近的路径不会误匹配', () => {
    expect(resolveResearchMenuKey('/view/gridiron')).toBe('');
  });
});
