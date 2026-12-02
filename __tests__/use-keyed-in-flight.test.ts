/**
 * @jest-environment jsdom
 */
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';
import { deferred } from './grid/deferred';

type Run = <T>(key: string, task: () => Promise<T>) => Promise<T>;

describe('useKeyedInFlight', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: Run | null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  function Harness() {
    const run = useKeyedInFlight();
    latest = run;
    return null;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
    act(() => {
      root.render(createElement(Harness));
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('同键在途时复用同一个请求，task 不重复执行', async () => {
    const gate = deferred<number>();
    const task = jest.fn(() => gate.promise);
    const first = latest!('a', task);
    const second = latest!('a', task);

    expect(task).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('请求成功后释放该键，之后可再次发起', async () => {
    await act(async () => {
      await latest!('a', async () => 1);
    });
    const task = jest.fn(async () => 2);
    await act(async () => {
      await expect(latest!('a', task)).resolves.toBe(2);
    });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('请求失败后同样释放该键，错误原样抛给调用方', async () => {
    const failure = new Error('network down');
    await act(async () => {
      await expect(latest!('a', async () => Promise.reject(failure))).rejects.toBe(failure);
    });
    // 失败已释放：下一次是新请求
    await act(async () => {
      await expect(latest!('a', async () => 3)).resolves.toBe(3);
    });
  });

  it('不同键互不影响', async () => {
    const gateA = deferred<number>();
    const taskB = jest.fn(async () => 'b');
    const requestA = latest!('a', () => gateA.promise);
    await act(async () => {
      await expect(latest!('b', taskB)).resolves.toBe('b');
    });
    expect(taskB).toHaveBeenCalledTimes(1);
    await act(async () => {
      gateA.resolve(1);
      await expect(requestA).resolves.toBe(1);
    });
  });

  it('重渲染后返回同一个函数，可安全放进依赖数组', () => {
    const before = latest;
    act(() => {
      root.render(createElement(Harness));
    });
    expect(latest).toBe(before);
  });
});
