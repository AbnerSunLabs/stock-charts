/** @jest-environment node */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('FamilyAssetHistoryLine source contract', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/family/family-asset-history-line.tsx'),
    'utf8'
  );

  it('X 轴按真实时间比例排布，跨年刻度走时间轴格式化', () => {
    expect(source).toContain('type="number"');
    expect(source).toContain('scale="time"');
    expect(source).toContain('dataKey="timestamp"');
    expect(source).toContain('formatTimeAxisTick');
    expect(source).toContain('buildTimeAxisTicks');
    expect(source).not.toContain('dataKey="date"');
    expect(source).toContain('family-editorial-tooltip__date">{row.date}');
  });
});
