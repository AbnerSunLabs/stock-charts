/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { HelpTooltip } from '@/components/shared/help-tooltip';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('HelpTooltip 点击交互保护', () => {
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
  });

  it('嵌套在 <label htmlFor> 内时，点击问号图标不会误触发关联开关翻转', () => {
    const onSwitchClick = jest.fn();

    act(() => {
      root.render(
        createElement(
          'div',
          null,
          createElement(
            'label',
            { htmlFor: 'dynamic-switch' },
            '启用动态间距',
            createElement(HelpTooltip, { title: '按档位逐级放大价格步长' })
          ),
          createElement('button', {
            id: 'dynamic-switch',
            type: 'button',
            role: 'switch',
            onClick: onSwitchClick,
          })
        )
      );
    });

    const trigger = container.querySelector<HTMLElement>('[aria-label="查看说明"]');
    expect(trigger).not.toBeNull();

    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      trigger?.dispatchEvent(clickEvent);
    });

    // preventDefault 已拦截 <label> 的默认激活，不误触发关联开关
    expect(clickEvent.defaultPrevented).toBe(true);
    expect(onSwitchClick).not.toHaveBeenCalled();
  });
});
