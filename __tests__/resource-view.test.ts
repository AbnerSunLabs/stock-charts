import { resolveResourceView } from '@/lib/resource-view';

describe('resolveResourceView', () => {
  it('未成功且还在读时是加载，不进空态', () => {
    expect(
      resolveResourceView({
        fetched: false,
        loading: true,
        error: null,
        isEmpty: true,
      })
    ).toEqual({ phase: 'loading', staleError: null });
  });

  it('首帧尚未开读时也保持加载，避免先闪空态', () => {
    expect(
      resolveResourceView({
        fetched: false,
        loading: false,
        error: null,
        isEmpty: true,
      })
    ).toEqual({ phase: 'loading', staleError: null });
  });

  it('首次失败是错误，不是空列表', () => {
    expect(
      resolveResourceView({
        fetched: false,
        loading: false,
        error: 'down',
        isEmpty: true,
      })
    ).toEqual({ phase: 'error', staleError: null });
  });

  it('首次失败的重试过程中回到加载', () => {
    expect(
      resolveResourceView({
        fetched: false,
        loading: true,
        error: 'down',
        isEmpty: true,
      })
    ).toEqual({ phase: 'loading', staleError: null });
  });

  it('成功但没有条目时是空态', () => {
    expect(
      resolveResourceView({
        fetched: true,
        loading: false,
        error: null,
        isEmpty: true,
      })
    ).toEqual({ phase: 'empty', staleError: null });
  });

  it('成功且有条目时是就绪', () => {
    expect(
      resolveResourceView({
        fetched: true,
        loading: false,
        error: null,
        isEmpty: false,
      })
    ).toEqual({ phase: 'ready', staleError: null });
  });

  it('空结果刷新失败时保留空态，并附上错误', () => {
    expect(
      resolveResourceView({
        fetched: true,
        loading: false,
        error: 'down',
        isEmpty: true,
      })
    ).toEqual({ phase: 'empty', staleError: 'down' });
  });

  it('有数据时刷新失败仍展示上次结果', () => {
    expect(
      resolveResourceView({
        fetched: true,
        loading: true,
        error: 'down',
        isEmpty: false,
      })
    ).toEqual({ phase: 'ready', staleError: 'down' });
  });
});
