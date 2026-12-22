import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { useGridEtfIndexes } from '@/hooks/use-grid-etf-indexes';
import { fetchEtfTrackingIndexes } from '@/lib/supabase/etf-pool-repository';

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({}),
}));
jest.mock('@/lib/supabase/etf-pool-repository');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test('按 ETF 代码批量匹配，仅保留点位跟踪页已收录的指数', async () => {
  const fetchIndexes = jest.mocked(fetchEtfTrackingIndexes);
  fetchIndexes.mockResolvedValue(new Map([
    ['512980', '399971.SZ'],
    ['513970', 'HSCGSI.HI'],
  ]));
  const root = createRoot(document.createElement('div'));
  let getIndex: ReturnType<typeof useGridEtfIndexes> | undefined;

  function Harness({ active }: { active: boolean }) {
    getIndex = useGridEtfIndexes(
      ['512980.SH', '512980', '5129801', '513970', ''],
      active
    );
    return null;
  }

  try {
    await act(async () => root.render(createElement(Harness, { active: false })));
    expect(fetchIndexes).not.toHaveBeenCalled();

    await act(async () => root.render(createElement(Harness, { active: true })));
    expect(fetchIndexes).toHaveBeenCalledWith({}, ['512980', '513970']);
    expect(getIndex?.('512980.SH')).toBe('399971.SZ');
    expect(getIndex?.('512980')).toBe('399971.SZ');
    expect(getIndex?.('5129801')).toBeUndefined();
    expect(getIndex?.('513970')).toBeUndefined();
    expect(getIndex?.('')).toBeUndefined();
  } finally {
    act(() => root.unmount());
  }
});
