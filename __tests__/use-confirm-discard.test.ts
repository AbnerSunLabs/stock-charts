/**
 * @jest-environment jsdom
 */
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from 'antd';
import { useConfirmDiscard } from '@/hooks/use-confirm-discard';
import { CONFIRM_Z_INDEX } from '@/lib/layer-z-index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness({
  dirty,
  onDiscard,
}: {
  dirty: boolean;
  onDiscard: () => void;
}) {
  const requestClose = useConfirmDiscard();
  return createElement(
    'button',
    {
      type: 'button',
      onClick: () =>
        requestClose({
          isDirty: () => dirty,
          onDiscard,
        }),
    },
    '关闭'
  );
}

describe('useConfirmDiscard', () => {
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
    document.body.querySelectorAll('.ant-modal-root').forEach(node => node.remove());
  });

  function renderHarness(dirty: boolean, onDiscard: () => void): void {
    act(() => {
      root.render(
        createElement(App, null, createElement(Harness, { dirty, onDiscard }))
      );
    });
  }

  function clickClose(): void {
    const button = container.querySelector('button');
    act(() => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  }

  it('没改过直接关闭，不弹确认框', () => {
    const onDiscard = jest.fn();
    renderHarness(false, onDiscard);
    clickClose();
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.ant-modal-confirm')).toBeNull();
  });

  it('改过才确认；继续编辑不丢内容，放弃修改才关闭', () => {
    const onDiscard = jest.fn();
    renderHarness(true, onDiscard);
    clickClose();

    const dialog = document.querySelector('.ant-modal-confirm');
    expect(dialog?.textContent).toContain('放弃未保存的修改？');
    expect(dialog?.textContent).toContain('已填写的内容会丢失。');
    expect(onDiscard).not.toHaveBeenCalled();

    const wrap = document.querySelector('.ant-modal-wrap') as HTMLElement | null;
    expect(wrap?.style.zIndex).toBe(String(CONFIRM_Z_INDEX));

    const buttons = Array.from(dialog?.querySelectorAll('button') ?? []);
    const keep = buttons.find(button => button.textContent?.includes('继续编辑'));
    const discard = buttons.find(button => button.textContent?.includes('放弃修改'));
    expect(discard?.className).toMatch(/danger/);

    act(() => {
      keep?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onDiscard).not.toHaveBeenCalled();

    clickClose();
    const discardAgain = Array.from(
      document.querySelectorAll('.ant-modal-confirm button')
    ).find(button => button.textContent?.includes('放弃修改'));
    act(() => {
      discardAgain?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });
});
