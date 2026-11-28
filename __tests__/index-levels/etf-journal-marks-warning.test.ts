import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from 'antd';

import { useEtfJournalMarks } from '@/hooks/use-etf-journal-marks';

/**
 * 读取失败的警示行为测试：mock 掉 Supabase 客户端，
 * 让 getSession 按用例需要地「断网抛错」或「未登录返回空会话」。
 */
const mockAuth = {
  getSession: jest.fn(),
};

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getSession: mockAuth.getSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  }),
}));

type MessageLike = { warning: (content: string) => void };

let capturedMessage: MessageLike | null = null;

/** 从 App 上下文里捞出与 hook 共用的同一个 message 实例，便于 spy。 */
function Capture(): null {
  capturedMessage = App.useApp().message;
  return null;
}

/** 挂上被测 hook，把状态写到 DOM 上。 */
function Probe({ etfCode }: { etfCode: string }): ReturnType<typeof createElement> {
  const marks = useEtfJournalMarks(etfCode);
  return createElement('span', { 'data-status': marks.status });
}

describe('网格流水读取失败的警示', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
    mockAuth.getSession.mockReset();
    capturedMessage = null;
  });

  function renderProbe(): void {
    act(() =>
      root.render(
        createElement(App, null, createElement(Capture), createElement(Probe, { etfCode: '563360' })),
      ),
    );
  }

  function triggerReload(): void {
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
  }

  it('断网时回退快照并弹一次警示，退避窗口内的后续失败不重复弹', async () => {
    mockAuth.getSession.mockRejectedValue(new Error('network down'));
    renderProbe();
    const warnSpy = jest.spyOn(capturedMessage!, 'warning');
    await act(async () => {});

    expect(container.querySelector('[data-status]')?.getAttribute('data-status')).toBe('signed-out');
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('网格流水读取失败，图上买卖点可能不是最新');

    // 退避窗口内的再次失败（重新聚焦触发重读）：静默，不重复弹
    triggerReload();
    await act(async () => {});
    expect(warnSpy).toHaveBeenCalledTimes(1);

    // 过了退避窗口后的下一次失败：再弹一次
    const base = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(base + 61_000);
    triggerReload();
    await act(async () => {});
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it('未登录（无会话）不是失败：不弹警示，照常回退', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null } });
    renderProbe();
    const warnSpy = jest.spyOn(capturedMessage!, 'warning');
    await act(async () => {});

    expect(container.querySelector('[data-status]')?.getAttribute('data-status')).toBe('signed-out');
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
