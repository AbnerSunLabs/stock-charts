/** 经济观察四层宏观传导链分组标题（方案 A：资金价格 → 货币与信用 → 实体需求 → 就业与预期）。 */
export interface EconomyLayerHeaderProps {
  id: string;
  step: string;
  title: string;
  description: string;
}

/** 渲染单层宏观模块标题与一句话定位说明。 */
export function EconomyLayerHeader({
  id,
  step,
  title,
  description,
}: EconomyLayerHeaderProps) {
  return (
    <div id={id} className="eco-layer-head eco-jump">
      <div className="eco-layer-main">
        <span className="eco-layer-badge" aria-hidden="true">
          {step}
        </span>
        <h2 className="eco-layer-title">{title}</h2>
      </div>
      <p className="eco-layer-desc">{description}</p>
    </div>
  );
}
