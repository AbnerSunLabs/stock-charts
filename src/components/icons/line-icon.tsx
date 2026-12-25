import { useId, type CSSProperties } from 'react';

interface LineIconProps {
  className?: string;
  style?: CSSProperties;
  /** 进行中：绕中心旋转，交代还在请求 */
  spin?: boolean;
}

/**
 * 把导出的 SVG 内层画出来。
 * 闭眼图标带 mask，同一页出现多次时 id 必须分开，否则后一个会盖住前一个的镂空。
 */
function LineIcon({
  markup,
  className,
  style,
  spin = false,
}: LineIconProps & { markup: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const html = markup
    .replace(/id="([^"]+)"/g, (_, id: string) => `id="${id}-${uid}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${id}-${uid})`);
  const spinClass = spin ? 'animate-spin' : '';
  const classes = [spinClass, className].filter(Boolean).join(' ');
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={classes || undefined}
      style={{ display: 'inline-block', verticalAlign: '-0.125em', ...style }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

const ArrowLeftMarkup = `<path d="M21.7 12L3.7 12M9.2 17.5L3.7 12L9.2 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ArrowLeftIcon(props: LineIconProps) {
  return <LineIcon markup={ArrowLeftMarkup} {...props} />;
}

const ArrowRightMarkup = `<path d="M2.3 12L20.3 12M14.8 6.5L20.3 12L14.8 17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ArrowRightIcon(props: LineIconProps) {
  return <LineIcon markup={ArrowRightMarkup} {...props} />;
}

const BookOpenMarkup = `<path d="M12 8A3 3 0 0 1 15 5H20.25A1.75 1.75 0 0 1 22 6.75V16.25A1.75 1.75 0 0 1 20.25 18H15A3 3 0 0 0 12 21A3 3 0 0 0 9 18H3.75A1.75 1.75 0 0 1 2 16.25V6.75A1.75 1.75 0 0 1 3.75 5H9A3 3 0 0 1 12 8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 8L12 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function BookOpenIcon(props: LineIconProps) {
  return <LineIcon markup={BookOpenMarkup} {...props} />;
}

const ChartLineMarkup = `<path d="M3 21L21 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 15.5L8.5 8.5L13 13L21 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ChartLineIcon(props: LineIconProps) {
  return <LineIcon markup={ChartLineMarkup} {...props} />;
}

const ChartPieMarkup = `<path d="M10 14L20.22 14A1 1 0 0 1 21.159 15.343A9.75 9.75 0 1 1 8.657 2.841A1 1 0 0 1 10 3.78Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 9.25L14 3.78A1 1 0 0 1 15.343 2.841A9.75 9.75 0 0 1 21.159 8.657A1 1 0 0 1 20.22 10L14.75 10A0.75 0.75 0 0 1 14 9.25Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ChartPieIcon(props: LineIconProps) {
  return <LineIcon markup={ChartPieMarkup} {...props} />;
}

const CheckMarkup = `<path d="M2.991 11.784L9.316 18.11L20.991 5.29" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function CheckIcon(props: LineIconProps) {
  return <LineIcon markup={CheckMarkup} {...props} />;
}

const CircleHelpMarkup = `<path d="M2.25 12A9.75 9.75 0 1 1 21.75 12A9.75 9.75 0 1 1 2.25 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.344 8.388A2.75 2.75 0 1 1 12 11.85V13.05" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.4 17.15A1.6 1.6 0 1 1 13.6 17.15A1.6 1.6 0 1 1 10.4 17.15Z" fill="currentColor"/>`;

export function CircleHelpIcon(props: LineIconProps) {
  return <LineIcon markup={CircleHelpMarkup} {...props} />;
}

const ClockMarkup = `<path d="M2.25 12A9.75 9.75 0 1 1 21.75 12A9.75 9.75 0 1 1 2.25 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 12L12 6.25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 12L16.3 14.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ClockIcon(props: LineIconProps) {
  return <LineIcon markup={ClockMarkup} {...props} />;
}

const EyeMarkup = `<path d="M2 12A10.522 10.522 0 0 1 22 12A10.522 10.522 0 0 1 2 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.75 12A2.25 2.25 0 1 1 14.25 12A2.25 2.25 0 1 1 9.75 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function EyeIcon(props: LineIconProps) {
  return <LineIcon markup={EyeMarkup} {...props} />;
}

const EyeOffMarkup = `<defs><mask id="eye-off-m0" maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/><path d="M4.119 2.881L21.119 19.881" fill="none" stroke="#000" stroke-width="3.75" stroke-linecap="round"/></mask><mask id="eye-off-m1" maskUnits="userSpaceOnUse" x="-6" y="-6" width="36" height="36"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/><path d="M4.119 2.881L21.119 19.881" fill="none" stroke="#000" stroke-width="3.75" stroke-linecap="round"/></mask></defs><g mask="url(#eye-off-m0)"><path d="M2 12A10.522 10.522 0 0 1 22 12A10.522 10.522 0 0 1 2 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g><g mask="url(#eye-off-m1)"><path d="M13.591 13.591A2.25 2.25 0 0 1 10.409 10.409" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g><path d="M4.207 4.207L19.793 19.793" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function EyeOffIcon(props: LineIconProps) {
  return <LineIcon markup={EyeOffMarkup} {...props} />;
}

const LoaderMarkup = `<path d="M12 6.25L12 2.25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.066 7.934L18.894 5.106" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M17.75 12L21.75 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.066 16.066L18.894 18.894" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17.75L12 21.75" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.934 16.066L5.106 18.894" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.25 12L2.25 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.934 7.934L5.106 5.106" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function LoaderIcon(props: LineIconProps) {
  return <LineIcon markup={LoaderMarkup} {...props} />;
}

const LogOutMarkup = `<path d="M11 3H7.5A3.5 3.5 0 0 0 4 6.5V17.5A3.5 3.5 0 0 0 7.5 21H11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 12L22 12M16.5 6.5L22 12L16.5 17.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function LogOutIcon(props: LineIconProps) {
  return <LineIcon markup={LogOutMarkup} {...props} />;
}

const MoreHorizontalMarkup = `<path d="M2 12A2 2 0 1 1 6 12A2 2 0 1 1 2 12Z" fill="currentColor"/><path d="M10 12A2 2 0 1 1 14 12A2 2 0 1 1 10 12Z" fill="currentColor"/><path d="M18 12A2 2 0 1 1 22 12A2 2 0 1 1 18 12Z" fill="currentColor"/>`;

export function MoreHorizontalIcon(props: LineIconProps) {
  return <LineIcon markup={MoreHorizontalMarkup} {...props} />;
}

const PanelLeftCloseMarkup = `<path d="M2 9.85C2 7.435 2 5.904 2.952 4.952C3.904 4 5.435 4 7.85 4L16.15 4C18.565 4 20.096 4 21.048 4.952C22 5.904 22 7.435 22 9.85L22 14.15C22 16.565 22 18.096 21.048 19.048C20.096 20 18.565 20 16.15 20L7.85 20C5.435 20 3.904 20 2.952 19.048C2 18.096 2 16.565 2 14.15Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 5L9 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M17 9L14 12L17 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function PanelLeftCloseIcon(props: LineIconProps) {
  return <LineIcon markup={PanelLeftCloseMarkup} {...props} />;
}

const PanelLeftOpenMarkup = `<path d="M2 9.85C2 7.435 2 5.904 2.952 4.952C3.904 4 5.435 4 7.85 4L16.15 4C18.565 4 20.096 4 21.048 4.952C22 5.904 22 7.435 22 9.85L22 14.15C22 16.565 22 18.096 21.048 19.048C20.096 20 18.565 20 16.15 20L7.85 20C5.435 20 3.904 20 2.952 19.048C2 18.096 2 16.565 2 14.15Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 5L9 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 15L17 12L14 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function PanelLeftOpenIcon(props: LineIconProps) {
  return <LineIcon markup={PanelLeftOpenMarkup} {...props} />;
}

const PencilMarkup = `<path d="M4.877 21.207C3.504 21.72 2.856 21.962 2.447 21.553C2.038 21.144 2.28 20.496 2.793 19.123L3.742 16.581L17.106 3.217C17.599 2.724 18.199 2.124 18.945 2.124C19.69 2.124 20.29 2.724 20.783 3.217L20.783 3.217C21.276 3.71 21.876 4.31 21.876 5.055C21.876 5.801 21.276 6.401 20.783 6.894L7.419 20.258Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.834 4.489L19.511 8.166" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function PencilIcon(props: LineIconProps) {
  return <LineIcon markup={PencilMarkup} {...props} />;
}

const RotateCwMarkup = `<path d="M19.969 13.469A8.25 8.25 0 1 1 16.482 5.992" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.2 2.362L16.482 5.992L12.852 7.274" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function RotateCwIcon(props: LineIconProps) {
  return <LineIcon markup={RotateCwMarkup} {...props} />;
}

const TableMarkup = `<path d="M3 10.2C3 7.228 3 5.343 4.172 4.172C5.343 3 7.228 3 10.2 3L13.8 3C16.772 3 18.657 3 19.828 4.172C21 5.343 21 7.228 21 10.2L21 13.8C21 16.772 21 18.657 19.828 19.828C18.657 21 16.772 21 13.8 21L10.2 21C7.228 21 5.343 21 4.172 19.828C3 18.657 3 16.772 3 13.8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 9L21 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 15L21 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3L12 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function TableIcon(props: LineIconProps) {
  return <LineIcon markup={TableMarkup} {...props} />;
}

const HomeMarkup = `<path d="M3 10.5L12 3L21 10.5V19.5A1.5 1.5 0 0 1 19.5 21H4.5A1.5 1.5 0 0 1 3 19.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 21V13.5H15V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function HomeIcon(props: LineIconProps) {
  return <LineIcon markup={HomeMarkup} {...props} />;
}

const GlobeMarkup = `<path d="M2.25 12A9.75 9.75 0 1 1 21.75 12A9.75 9.75 0 1 1 2.25 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 2.25A4.95 9.75 0 0 0 12 21.75" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 2.25A4.95 9.75 0 0 1 12 21.75" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.25 12L21.75 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function GlobeIcon(props: LineIconProps) {
  return <LineIcon markup={GlobeMarkup} {...props} />;
}

const DownloadMarkup = `<path d="M3 14.5V18A3 3 0 0 0 6 21H18A3 3 0 0 0 21 18V14.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3L12 16.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 10.7L12 16.2L17.5 10.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function DownloadIcon(props: LineIconProps) {
  return <LineIcon markup={DownloadMarkup} {...props} />;
}

const LinkMarkup = `<path d="M10.25 6H8A6 6 0 0 0 8 18H10.25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.75 6H16A6 6 0 0 1 16 18H13.75" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.5 12L16.5 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function LinkIcon(props: LineIconProps) {
  return <LineIcon markup={LinkMarkup} {...props} />;
}

const ChevronDownMarkup = `<path d="M6 9L12 15L18 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ChevronDownIcon(props: LineIconProps) {
  return <LineIcon markup={ChevronDownMarkup} {...props} />;
}

const ChevronRightMarkup = `<path d="M9 6L15 12L9 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function ChevronRightIcon(props: LineIconProps) {
  return <LineIcon markup={ChevronRightMarkup} {...props} />;
}

const CloseMarkup = `<path d="M6 6L18 18M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

export function CloseIcon(props: LineIconProps) {
  return <LineIcon markup={CloseMarkup} {...props} />;
}
