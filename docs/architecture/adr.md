# 架构决策记录（Architecture Decision Records, ADR）

---

## ADR-001：显式声明直接依赖并建立零依赖架构守卫脚本

- **状态**：已采纳（Batch 0）
- **背景**：仓库在 `src/` 中直接导入 `@ant-design/icons`（11 处）与 `dayjs`（9 处），却未在 `package.json` 中声明；在 `npm` 扁平 hoisting 下被掩盖，但在 `pnpm` 严格模式（`scripts/orca-setup.sh` 默认工具链）下导致 `tsc --noEmit` 与 `next build` 直接失败。同时 `.eslintrc.json` 缺少 `"root": true`，且 CI 缺少显式 `lint` / `typecheck` / 架构依赖检查。
- **方案对比**：
  - 方案 A：引入 `dependency-cruiser` / `eslint-plugin-boundaries` 等第三方包。会增加构建依赖与配置复杂度。
  - 方案 B（选定）：显式补全 `package.json` 的直接依赖，基于仓库既有 `typescript` 编译器 API 编写零新增依赖的 `scripts/check-architecture.mjs` AST 静态分析守卫（Batch 9 由正则升级为完整 TypeScript AST），接入 `package.json`、`ci.yml` 与 Jest 架构契约测试。
- **Deletion Test**：该守卫脚本直接防止循环依赖、跨层违规、幽灵依赖与 `process.env` 散落回流，删掉它将失去自动化防回归能力，值得保留。

---

## ADR-002：拆分纯动效常量模块 `src/lib/motion-tokens.ts` 与 GSAP 运行时 `src/lib/motion.ts`

- **状态**：已采纳（Batch 1）
- **背景**：`src/lib/motion.ts` 顶层静态引入 `gsap`、`gsap/Flip`、`@gsap/react` 并注册插件；但 `sunburst`、`family-*`、`strategy-comparison-chart` 仅需要 `MOTION` 常量或 `isReducedMotion()`，导致非 GSAP 页面无谓打包 GSAP 运行时；同时 `AntdProvider` 与 `GridAntdProvider` 各自硬编码同一套动效时长。
- **决策**：将纯常量、`ANTD_MOTION_TOKENS` 与 `isReducedMotion()` 放入 `src/lib/motion-tokens.ts`，`src/lib/motion.ts` 仅负责 GSAP 注册并 re-export 常量。所有非 GSAP 调用方迁移至 `motion-tokens.ts`，Antd Provider 统一消费 `ANTD_MOTION_TOKENS`。

---

## ADR-003：收敛环境变量与公开配置至 `src/lib/config/env.ts`

- **状态**：已采纳（Batch 1）
- **背景**：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、`NEXT_PUBLIC_APP_URL`、`VERCEL_URL` 分散读取于 5 个文件中，存在重复校验和死文件 `src/lib/supabase/server.ts`。
- **决策**：建立 `src/lib/config/env.ts` 作为环境变量唯一权威读取点（Single Source of Truth），提供 `getSupabasePublicConfig()`、`getAppOrigin()`、`isDevelopmentEnv()`，删除未使用的 `src/lib/supabase/server.ts`，并由 `check-architecture.mjs` 禁止业务代码直接散落访问 `process.env`。

---

## ADR-004：Supabase 仓储层共性收口与 `FamilyFinanceRepository` 内部模块化

- **状态**：已采纳（Batch 2）
- **背景**：3 个用户数据仓储重复 `requireUserId`，2 个网格仓储重复 `mapPostgrestError`，3 个行情仓储重复分页循环与数字解析，`fund-nav-repository.ts` 混杂了浏览器 `/api` fallback 编排并反向依赖 `lib/index-levels`，`family-finance-repository.ts` 单文件 675 行混合 5 个聚合根。
- **决策**：
  - 提取 `src/lib/supabase/repository-helpers.ts` 封装鉴权、错误映射、安全数值解析与分页读取。
  - 将共享行情基础类型 `MarketClosePoint` 与 `extractEtfCode` 落位至 `src/lib/market/`，消除 `lib/supabase -> lib/index-levels` 和 `index-levels -> grid` 反向/跨领耦合。
  - 将 `loadChartFundNav` 客户端回退编排移出仓储层至 `src/lib/index-levels/fund-nav-loader.ts`。
  - 保持 `FamilyFinanceRepository` 公开 API 100% 不变，将其内部实现按领域拆为 `src/lib/supabase/family-finance/` 下高内聚模块（`mappers` / `members` / `ledger` / `policies` / `mental-accounts`），补齐枚举运行时校验与并行查询。

---

## ADR-005：Sunburst 域收口至 `src/lib/sunburst/` 并删除 `src/utils/`

- **状态**：已采纳（Batch 3）
- **背景**：`src/utils/` 中全部 4 个文件均仅服务于 Sunburst，与 `src/lib/sunburst/` 形成平行目录；`sunburst-visual-config.ts` 为 8 行浅封装（2 个别名仅 1 个调用方）；`sunburst/page.tsx` 混入纯导出/日期工具函数。
- **决策**：将 Sunburst 全部纯逻辑迁移并收敛至 `src/lib/sunburst/`，删除整个 `src/utils/` 目录与浅封装 `sunburst-visual-config.ts`，统一金额/百分比计算口径，消除 `sunburst-chart.tsx` 与 `position-config-form.tsx` 中的重复逻辑。

---

## ADR-006：Grid 领域类型唯一源与保留 V1 快照读取兼容

- **状态**：已采纳（Batch 4 & 5）
- **背景**：`GridParams` 与 `GridStrategyParamsV2`、`GridType` 与 `GridLayerLabel` 完全重复；`src/lib/grid-calculator.ts` 在生产代码 0 调用；根 `src/lib/grid-*.ts` 与 `src/lib/grid/*` 并存；`grid/page.tsx` 达 1165 行且与 `useGridParams` 拆分持有草稿状态、重复实例化仓储与行情拉取。
- **决策**：
  - `GridParams` 与 `GridType` 作为唯一权威定义，`GridStrategyParamsV2` / `GridLayerLabel` 退化为类型别名以保持调用方兼容；删除无生产调用方的 `src/lib/grid-calculator.ts`；统一所有网格纯逻辑到 `src/lib/grid/`（含从 `components/grid/` 迁出的纯视图/统计计算）。
  - 保留 `legacy-adapter.ts` 对 Supabase `schema_version = 1` 快照的兼容（详见 backlog 待确认 #1），但消除 `buildLegGridRowMap` 等副本，消除 `computeStrategyTradeStats` / `GridTradeJournal` 的 O(N²) 热点。
  - 将 `dynamicGridEnabled`/`dynamicGridMode` 收归 `useGridParams`，拆分 `useGridLatestClose`、`useGridNameModal`、`useGridTradeEntry` 与 `<GridCalculatorWorkspace />`，收口状态所有权。

---

## ADR-007：Index-Levels 交易标注引擎解耦与 Chart/Tracker 拆分

- **状态**：已采纳（Batch 6）
- **背景**：`media-etf-trades.ts` 既存 512980 静态数据又承载公共类型和算法，导致其余 7 个交易文件与组件全部耦合到它；`index-level-chart.tsx` (1271行) 与 `index-level-tracker.tsx` (832行) 混杂几何引擎、状态机、格式化与子视图。
- **决策**：抽离纯类型与标注算法至 `src/lib/index-levels/trade-marks.ts`，抽离纯 SVG 几何与坐标引擎至 `src/lib/index-levels/chart-geometry.ts`（一次计算峰值避免 hover 全扫），抽离通用异步序列 Hook `useAsyncSeries` 消除 3× 重复状态机，并将子视图拆为独立组件文件。

---

## ADR-008：家庭财务 `AuthGate` 路由布局提升与共享样式 Token 修复

- **状态**：已采纳（Batch 7）
- **背景**：`AuthGate` 重复包裹在 3 个子页中导致切页重验闪烁；`globals.css` / `grid.css` / `index-levels.css` 存在未定义变量（`--text`、`--duration-*`、`--ease-out-expo`）与未定义 `fade-in` 动画（实际破坏了 `.motion-enter`）；`.ds-help-tooltip` 跨两份 CSS 复制且家庭财务页不可用。
- **决策**：新建 `src/app/view/family/layout.tsx` 统一承载 `<AuthGate>`；将 `.ds-help-tooltip` 与基础 Tooltip token 收口至 `globals.css` 使 `HelpTooltip` 全站可用；修复全部未定义 CSS 变量/动画引用与重复选择器块。

---

## ADR-009：外部数据代理 API 超时、Singleflight 去重与缓存头统一

- **状态**：已采纳（Batch 8）
- **背景**：`/api/index-levels/{pe,fund-nav,cmb-fx}` 均缺少 fetch 超时保护，`/api/index-levels/pe` 并发无去重，缓存策略与错误边界不一致，`/auth/callback` 缺 `Cache-Control: no-store`。
- **决策**：建立 `src/lib/api/fetch-with-timeout.ts` 统一提供可取消的超时 fetch；为 `csindex-pe.ts` 增加进程内 in-flight Promise 去重；统一 4 个路由的 `Cache-Control` 响应头并补齐契约单测。
