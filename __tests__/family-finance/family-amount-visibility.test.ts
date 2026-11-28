/**
 * 金额显隐共享状态（useFamilyAmountVisibilityState）行为测试：
 * 三页（总览/记账/保单）读写同一份，localStorage 持久化、默认隐藏、storage 故障可降级。
 */

import { act, createElement, Fragment, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useFamilyAmountVisibilityState } from '@/components/family/family-amount-visibility';

// React 18 要求显式声明 act 测试环境，否则每次 render/unmount 都打 act 警告
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface ProbeProps {
  id: string;
  latest: { current: { id: string; visible: boolean } | null };
}

/** 探针组件：把共享 hook 的状态透传到 DOM，供测试断言与交互。 */
function Probe({ id, latest }: ProbeProps) {
  const [visible, setVisible] = useFamilyAmountVisibilityState();
  useEffect(() => {
    latest.current = { id, visible };
  });
  return createElement('button', {
    'data-testid': id,
    'data-visible': String(visible),
    onClick: () => setVisible(prev => !prev),
  });
}

describe('useFamilyAmountVisibilityState（三页共享金额显隐状态）', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    window.localStorage.clear();
    jest.restoreAllMocks();
  });

  /** 渲染若干探针，返回「点击/读取各探针可见态」的工具。 */
  async function renderProbes(ids: string[]) {
    const latest: { current: { id: string; visible: boolean } | null } = {
      current: null,
    };
    await act(async () => {
      root.render(
        createElement(
          Fragment,
          null,
          ids.map(id => createElement(Probe, { key: id, id, latest }))
        )
      );
    });
    return {
      /** 点击指定探针（触发函数式切换） */
      click: async (id: string) => {
        await act(async () => {
          container.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click();
        });
      },
      /** 读取指定探针当前可见态 */
      visibleOf: (id: string) =>
        container
          .querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)
          ?.dataset.visible,
    };
  }

  it('无持久化值时默认隐藏（false）', async () => {
    const { visibleOf } = await renderProbes(['a']);
    expect(visibleOf('a')).toBe('false');
  });

  it('切换后写入 localStorage，且同挂载树内多个实例同步', async () => {
    const { click, visibleOf } = await renderProbes(['a', 'b']);
    await click('a');
    expect(visibleOf('a')).toBe('true');
    expect(visibleOf('b')).toBe('true');
    expect(window.localStorage.getItem('family-finance:amounts-visible')).toBe('1');
  });

  it('再次切换回隐藏时持久化为 0', async () => {
    const { click } = await renderProbes(['a']);
    await click('a');
    await click('a');
    expect(window.localStorage.getItem('family-finance:amounts-visible')).toBe('0');
  });

  it('新挂载实例读取持久化值：跨页面（模拟切路由重挂载）不重置', async () => {
    window.localStorage.setItem('family-finance:amounts-visible', '1');
    const { visibleOf } = await renderProbes(['fresh']);
    // 挂载后对齐持久化值（初始渲染固定 false，避免水合错位）
    expect(visibleOf('fresh')).toBe('true');
  });

  it('localStorage 读取被禁用时不崩溃，按默认隐藏降级', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage is disabled');
    });
    const { visibleOf } = await renderProbes(['a']);
    expect(visibleOf('a')).toBe('false');
  });

  it('localStorage 写入被禁用时切换仍生效（会话内广播降级）', async () => {
    const setItemMock = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('Storage is disabled');
      });
    const { click, visibleOf } = await renderProbes(['a', 'b']);
    await click('a');
    expect(visibleOf('a')).toBe('true');
    expect(visibleOf('b')).toBe('true');
    expect(setItemMock).toHaveBeenCalled();
  });
});
