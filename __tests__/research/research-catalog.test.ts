import {
  RESEARCH_TOOLS,
  SUNBURST_TOOL_LABEL,
  resolveResearchMenuKey,
} from '@/components/research/research-catalog';

describe('resolveResearchMenuKey', () => {
  it('工具详情高亮对应菜单', () => {
    expect(resolveResearchMenuKey('/view/sunburst')).toBe('/view/sunburst');
    expect(resolveResearchMenuKey('/view/grid')).toBe('/view/grid');
    expect(resolveResearchMenuKey('/view/index-levels')).toBe('/view/index-levels');
  });

  it('工具子路径仍高亮该工具', () => {
    expect(resolveResearchMenuKey('/view/sunburst/opengraph-image')).toBe('/view/sunburst');
  });

  it('一览页和未知路径不点亮菜单', () => {
    expect(resolveResearchMenuKey('/view/tools')).toBe('');
    expect(resolveResearchMenuKey('/view/tools/extra')).toBe('');
  });

  it('前缀相近的路径不会误匹配', () => {
    expect(resolveResearchMenuKey('/view/gridiron')).toBe('');
  });
});

describe('命名统一（单一事实源）', () => {
  it('目录中旭日图工具的 label 使用统一名称常量', () => {
    const sunburst = RESEARCH_TOOLS.find(tool => tool.href === '/view/sunburst');
    expect(sunburst?.label).toBe(SUNBURST_TOOL_LABEL);
  });

  it('统一名称为「资产旭日图」，页内标题 / 浏览器标签 / 导出前缀均以此为准', () => {
    expect(SUNBURST_TOOL_LABEL).toBe('资产旭日图');
  });
});
