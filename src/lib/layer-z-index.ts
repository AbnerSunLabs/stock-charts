/**
 * 浮层叠放。
 * 网格页把 antd `zIndexPopupBase` 设为 10000，Modal/Drawer 约 10100，
 * 内部下拉再抬高后大约到 11000；自建命名浮层是 1100。
 * Tooltip 必须高于这些浮层，确认框必须高于 Tooltip
 * （确认框之上不再有其他浮层）。
 * `globals.css` 的 `--z-tooltip` / `--z-confirm` 必须与这里相同。
 */
export const TOOLTIP_Z_INDEX = 11500;

/** 高于 Tooltip。确认框的行内 z-index 会被样式里的 !important 再压一层。 */
export const CONFIRM_Z_INDEX = 13000;
