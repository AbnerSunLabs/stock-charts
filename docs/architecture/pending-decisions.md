# 架构治理待确认事项清单（Pending Decisions）

> 本文档整理自 2026-12-02 全仓架构降熵治理（分支 `refactor/arch-deentropy`）。
> 以下 8 项均涉及**产品取舍、存量持久化数据兼容或跨仓库（`scheduled-tasks`）数据库变更**，在本次重构中均保持原行为不变，集中记录供后续逐项拍板。

---

## 决策总览

| 编号 | 类别 | 主题 | 影响范围 | 推荐默认项 | 状态 |
|---|---|---|---|---|---|
| [PD-001](#pd-001彻底移除网格-v1-legacy-结构与-legacy-adapterts) | 数据兼容 | 彻底移除网格 V1 legacy 结构与 `legacy-adapter.ts` | 网格计算器 / 云端策略快照 | 暂保留兼容 | 待确认 |
| [PD-002](#pd-002家庭财务转账与心理账户关联更新的事务原子性) | 跨仓 / 数据库 | 家庭财务转账与心理账户关联更新的事务原子性 | 家庭财务 / `scheduled-tasks` | 后续补 Postgres RPC | 待确认 |
| [PD-003](#pd-003最新行情查询fetchlatestindexcloses--fetchlatestetfcloses的-n1-优化) | 跨仓 / 性能 | 最新行情查询的 N+1 优化 | 指数观察 / 网格看板 / `scheduled-tasks` | 标的增多时补 RPC | 待确认 |
| [PD-004](#pd-0045-个未挂载历史组件模块的去留) | 产品清理 | 5 个未挂载历史组件/模块的去留 | 指数观察 / 家庭财务 | 逐项确认后删除 | 待确认 |
| [PD-005](#pd-005非-a-股指数的已收盘判定口径) | 业务口径 | 非 A 股指数的已收盘判定口径 | 指数观察 / `scheduled-tasks` | 核对抓取节奏后定夺 | 待确认 |
| [PD-006](#pd-006公开代理-apiapiindex-levels的分布式限流) | 安全 / 运维 | 公开代理 API 的分布式限流 | `/api/index-levels/*` | 先用 Vercel Firewall / CDN | 待确认 |
| [PD-007](#pd-007首页展示-auth_error-登录失败提示) | 产品体验 | 首页展示 `/?auth_error=` 登录失败提示 | 首页 / OAuth 回调 | 补 toast 提示并清理 URL | 待确认 |
| [PD-008](#pd-008网格引擎中已无-ui-入口的残留计算分支) | 功能裁剪 | 网格引擎中已无 UI 入口的残留计算分支 | 网格领域引擎与类型 | 确认下线后裁剪 | 待确认 |

---

## 逐项详情

### PD-001：彻底移除网格 V1 legacy 结构与 `legacy-adapter.ts`

- **类别**：产品 / 数据兼容
- **涉及文件**：
  - `src/lib/grid/legacy-adapter.ts`
  - `src/types/grid.ts`（`GridRow`、`StressTest`）
  - `src/types/grid-strategy-storage.ts`（`schema_version = 1` 快照结构）
- **现状与背景**：
  - 网格引擎内部主路径已全面基于 V2 腿级模型（`GridLeg` / `GridAggregatedRow` / `StressTestV2`），但 Supabase 表 `grid_strategies.result_snapshot` 中已保存的存量 `schema_version = 1` 记录仍依赖 `gridData` 与 `stressTest` 字段。
  - 本次治理消除了 `buildLegGridRowMap` 等重复实现，统一收口到 `legacy-adapter.ts`，但保留了 V1 读取兼容以防历史云端策略打不开。
- **备选方案**：
  - **方案 A（当前策略）**：继续保留 `legacy-adapter.ts` 作为单一兼容边界，零数据风险。
  - **方案 B**：升级云端快照至 `schema_version = 2` 并对存量记录做一次性迁移（或重算回填），迁移完成后彻底删除 `legacy-adapter.ts` 与 `GridRow` 兼容字段。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B`

---

### PD-002：家庭财务转账与心理账户关联更新的事务原子性

- **类别**：跨仓 / 数据库
- **涉及文件**：
  - `src/lib/supabase/family-finance/ledger.ts`（`transferLedgerAmount`）
  - `src/lib/supabase/family-finance/mental-accounts.ts`（`upsertMentalAccount`）
  - 关联仓库：`../scheduled-tasks`（DDL / RPC 权威来源，见 `.cursor/rules/dual-repo-data-boundary.mdc`）
- **现状与背景**：
  - 当前 `transferLedgerAmount`（扣减转出账户 + 增加转入账户）与 `upsertMentalAccount`（写主表 + 删旧关联 + 插新关联）都是在前端通过多步 Supabase 请求加手工回滚完成的。
  - 若在两步之间发生网络断连或回滚失败，理论上可能产生半写状态。受双仓数据边界规范约束，本仓库不新建 SQL / Migration。
- **备选方案**：
  - **方案 A**：维持现状（个人低频手动操作，当前已做串行失败回滚提示）。
  - **方案 B**：在 `scheduled-tasks` 新增 Postgres RPC 函数将转账与心理账户关联更新包裹进单一数据库事务，前端改为单次 `supabase.rpc(...)` 调用。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B`

---

### PD-003：最新行情查询（`fetchLatestIndexCloses` / `fetchLatestEtfCloses`）的 N+1 优化

- **类别**：跨仓 / 性能
- **涉及文件**：
  - `src/lib/supabase/index-daily-repository.ts`
  - `src/lib/supabase/etf-daily-repository.ts`
  - 关联仓库：`../scheduled-tasks`
- **现状与背景**：
  - 当前获取多个指数或 ETF 最新收盘价时，对每个标的并发发起一条带 `limit(5)` / `limit(8)` 的查询（PostgREST 不原生支持按分组取 Top-N）。
  - 目前标的数不多，并发请求延迟可控；但随着跟踪标的或用户网格策略数量增加，请求数会线性增长。
- **备选方案**：
  - **方案 A**：维持现状，直到跟踪标的数明显增长（例如 > 20 个）再优化。
  - **方案 B**：在 `scheduled-tasks` 提供 Postgres 视图或 RPC（如 `DISTINCT ON (code) ... ORDER BY code, trade_date DESC`），前端合并为单次查询。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B`

---

### PD-004：5 个未挂载历史组件/模块的去留

- **类别**：产品清理
- **涉及文件**：
  1. `src/components/index-levels/index-level-gauge.tsx`
  2. `src/components/index-levels/index-quote-ledger.tsx`
  3. `src/components/index-levels/index-strategy-cards.tsx`
  4. `src/components/family/family-member-distribution-pie.tsx` 与 `src/lib/family-finance/member-distribution-pie.ts`
  5. `src/lib/index-levels/gauge.ts`
- **现状与背景**：
  - 前 3 个组件当前未挂载在任何路由页面中，但 `docs/motion-system.md` 第 7 节 明确备注「保留不删」，因此本次治理仅修复了 `index-strategy-cards.tsx` 的跨层 CSS 引用，未将其删除。
  - `family-member-distribution-pie.tsx` 及对应纯函数目前仅被单元测试引用，家庭财务页面已改用桑基图与卡片展示。
  - `src/lib/index-levels/gauge.ts` 生产代码 0 引用，且其几何计算与 `index-level-gauge.tsx` 已不兼容。
- **备选方案**：
  - **方案 A**：按原约定继续保留前 3 个组件，仅删除无文档背书的 `gauge.ts` 与 `family-member-distribution-pie.*`。
  - **方案 B**：确认 5 项全部废弃，同步更新 `docs/motion-system.md` 并彻底删除。
  - **方案 C**：全部暂保留不动。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B` / `[ ] 方案 C`

---

### PD-005：非 A 股指数的已收盘判定口径

- **类别**：业务口径
- **涉及文件**：
  - `src/lib/supabase/index-daily-repository.ts`
  - `src/lib/market/ashare-close.ts`（`isSettledAshareClose`）
- **现状与背景**：
  - 当前 `index-daily-repository.ts` 对 `index_daily_metrics` 中所有指数统一套用上海时间 15:00 已收盘规则，覆盖了非 A 股标的：`HSI.HI`、`HSHCI.HI`（港股 16:00 收盘）、`SPX.OTH`（美股次日凌晨收盘）、`USDCNH.OTH`（外汇）。
- **备选方案**：
  - **方案 A**：维持统一口径（前提：`scheduled-tasks` 仅在各市场收盘后才写入当日正式收盘行，不会在盘中写入未定稿值）。
  - **方案 B**：核对 `scheduled-tasks` 各市场写入节奏后，在 `src/lib/market/` 按市场类型区分已收盘判定规则（A 股 15:00 / 港股 16:00 / 美股美东 16:00）。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B`

---

### PD-006：公开代理 API（`/api/index-levels/*`）的分布式限流

- **类别**：安全 / 运维
- **涉及文件**：
  - `src/app/api/index-levels/pe/route.ts`
  - `src/app/api/index-levels/fund-nav/route.ts`
  - `src/app/api/index-levels/cmb-fx/route.ts`
- **现状与背景**：
  - `CLAUDE.md` 安全规则要求「API 必须有速率限制」。
  - 本次治理已为上述 3 个代理路由补齐上游超时保护（`fetchWithTimeout`）、同进程 in-flight 去重（`csindex-pe.ts`）与 `Cache-Control: public, max-age=3600` 缓存头。
  - 但在 Vercel Serverless 环境下，进程内内存限流无法跨实例共享，真正生效的速率限制需要外部基础设施支持。
- **备选方案**：
  - **方案 A（零成本）**：在 Vercel 控制台直接为 `/api/index-levels/*` 配置 Vercel Firewall Rate Limiting 规则，配合现有 1 小时 CDN 缓存。
  - **方案 B**：接入 Upstash Redis（`@upstash/ratelimit`）在路由层实现分布式限流（需新增外部服务与环境变量）。
  - **方案 C**：个人站点低流量，暂维持当前 CDN 缓存 + 超时 + 去重保护。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B` / `[ ] 方案 C`

---

### PD-007：首页展示 `/?auth_error=` 登录失败提示

- **类别**：产品体验
- **涉及文件**：
  - `src/app/auth/callback/route.ts`
  - `src/app/page.tsx`
- **现状与背景**：
  - OAuth 回调路由 `/auth/callback` 在缺少 code、配置缺失或换取 session 失败时，会重定向回 `/?auth_error=missing_code|config|exchange`。
  - 当前首页 `src/app/page.tsx` 未消费 `auth_error` 查询参数，登录失败后用户只会看到未登录的首页，缺乏明确错误提示。
- **备选方案**：
  - **方案 A**：在首页读取 `auth_error` 参数，映射为友好中文提示并通过 Antd `message.error` 弹出，同时用 `router.replace('/')` 清理地址栏参数。
  - **方案 B**：维持现状不展示。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B`

---

### PD-008：网格引擎中已无 UI 入口的残留计算分支

- **类别**：功能裁剪
- **涉及文件**：
  - `src/types/grid.ts`
  - `src/types/grid-v2.ts`
  - `src/lib/grid/grid-run-calculation.ts`
  - `src/lib/grid/grid-engine.ts`
- **现状与背景**：
  - 网格计算引擎与领域类型中仍保留了 `budgetMode: 'auto'`（按 `totalBudget` 自动反推单格金额）、`currentPrice` 止损态判定、`atr20Pct` 波动率预警等计算分支与对应单元测试。
  - 当前网格计算器页面表单（`GridParamsPanel`）已无这些字段的输入入口。
- **备选方案**：
  - **方案 A**：作为引擎能力储备继续保留（将来如重新开放自动配资/波动率告警可直接接回 UI）。
  - **方案 B**：确认上述功能永久下线，从类型定义、引擎分支与测试中统一裁剪，进一步降低领域模型复杂度。
- **决策结果**：`[ ] 方案 A` / `[ ] 方案 B`
