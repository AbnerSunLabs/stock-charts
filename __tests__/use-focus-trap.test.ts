/**
 * @jest-environment jsdom
 */
import { act, createElement, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import {
  cycleTabFocus,
  handleDialogKey,
  listTabbable,
  obscuredByAnotherDialog,
} from '@/lib/focus-trap';

function press(key: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(event);
  return event;
}

describe('焦点圈闭', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('Tab 在边界折返，tabindex=-1 的遮罩不计入', () => {
    const dialog = document.createElement('div');
    dialog.innerHTML =
      '<button type="button" tabindex="-1">遮罩</button><button type="button">关闭</button><a href="#post">原文</a>';
    document.body.appendChild(dialog);
    const [close, link] = listTabbable(dialog);
    expect(listTabbable(dialog)).toEqual([close, link]);

    link.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    cycleTabFocus(dialog, tab);
    expect(document.activeElement).toBe(close);
    expect(tab.defaultPrevented).toBe(true);

    const back = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      cancelable: true,
    });
    cycleTabFocus(dialog, back);
    expect(document.activeElement).toBe(link);
    expect(back.defaultPrevented).toBe(true);
  });

  it('内容在 inert 里，或旁边有另一个打开的对话框时，不拦截键盘', () => {
    const stage = document.createElement('div');
    stage.setAttribute('inert', '');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    stage.appendChild(dialog);
    document.body.appendChild(stage);
    const onEscape = jest.fn();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handleDialogKey(escape, dialog, true, onEscape);
    expect(onEscape).not.toHaveBeenCalled();
    expect(escape.defaultPrevented).toBe(false);
    expect(obscuredByAnotherDialog(dialog)).toBe(true);

    stage.removeAttribute('inert');
    const login = document.createElement('div');
    login.setAttribute('role', 'dialog');
    login.setAttribute('aria-label', '登录');
    document.body.appendChild(login);
    handleDialogKey(escape, dialog, true, onEscape);
    expect(onEscape).not.toHaveBeenCalled();

    login.style.visibility = 'hidden';
    const visibleEscape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handleDialogKey(visibleEscape, dialog, true, onEscape);
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(visibleEscape.defaultPrevented).toBe(true);
  });
});

describe('useFocusTrap', () => {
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

  it('可见后焦点进入关闭按钮，Esc 关闭，再把焦点还给触发按钮', () => {
    const onEscape = jest.fn();

    function Harness({
      active,
      focusReady,
    }: {
      active: boolean;
      focusReady: boolean;
    }) {
      const dialogRef = useRef<HTMLDivElement>(null);
      const closeRef = useRef<HTMLButtonElement>(null);
      useFocusTrap({
        active,
        focusReady,
        containerRef: dialogRef,
        initialFocusRef: closeRef,
        onEscape,
      });
      return createElement(
        'div',
        null,
        createElement('button', { type: 'button', id: 'trigger' }, '打开'),
        createElement(
          'div',
          { ref: dialogRef, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'E大怎么说' },
          createElement('button', { type: 'button', ref: closeRef }, '关闭'),
          createElement('a', { href: '#post' }, '原文')
        )
      );
    }

    const show = (active: boolean, focusReady: boolean): void => {
      act(() => {
        root.render(createElement(Harness, { active, focusReady }));
      });
    };
    const trigger = () => document.getElementById('trigger') as HTMLButtonElement;

    show(false, false);
    act(() => trigger().focus());
    show(true, false);
    expect(document.activeElement).toBe(trigger());
    const held = press('Tab');
    expect(held.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(trigger());

    show(true, true);
    expect(document.activeElement?.textContent).toBe('关闭');
    press('Tab', true);
    expect(document.activeElement?.textContent).toBe('原文');
    const wrapped = press('Tab');
    expect(wrapped.defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe('关闭');

    press('Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
    show(false, false);
    expect(document.activeElement).toBe(trigger());
  });
});
