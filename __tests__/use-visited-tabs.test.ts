/**
 * @jest-environment jsdom
 */
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { rememberVisitedTab, useVisitedTabs } from '@/hooks/use-visited-tabs';

describe('rememberVisitedTab', () => {
  it('新页签追加在后面，重复进入不换数组', () => {
    const first = rememberVisitedTab(['calc'], 'board');
    expect(first).toEqual(['calc', 'board']);
    expect(rememberVisitedTab(first, 'board')).toBe(first);
  });
});

describe('useVisitedTabs', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('切走再切回时已访问分区仍挂着，内部状态还在', () => {
    function Pane() {
      const [value, setValue] = useState('one');
      return createElement(
        'button',
        { type: 'button', onClick: () => setValue('two') },
        value
      );
    }

    function Harness({ tab }: { tab: 'calc' | 'board' }) {
      const visited = useVisitedTabs(tab);
      return createElement(
        'div',
        null,
        visited.includes('calc')
          ? createElement('div', { hidden: tab !== 'calc' }, createElement(Pane))
          : null,
        createElement('span', null, visited.join(','))
      );
    }

    act(() => {
      root.render(createElement(Harness, { tab: 'calc' }));
    });
    const button = container.querySelector('button');
    expect(button?.textContent).toBe('one');
    act(() => button?.click());
    expect(button?.textContent).toBe('two');

    act(() => {
      root.render(createElement(Harness, { tab: 'board' }));
    });
    expect(container.querySelector('span')?.textContent).toBe('calc,board');
    expect(container.querySelector('button')).not.toBeNull();

    act(() => {
      root.render(createElement(Harness, { tab: 'calc' }));
    });
    expect(container.querySelector('button')?.textContent).toBe('two');
  });
});
