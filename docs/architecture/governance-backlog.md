# 架构治理进度、问题清单与优化任务池（Governance Backlog）

> 持续维护文件。记录全仓架构熵审计结果、重复实现清单、规范偏离清单、批次执行进度与需人工拍板的待确认事项。
>
> **隔离工作树**：`/Users/abnersun/Downloads/code/stock-charts-arch-deentropy`（分支 `refactor/arch-deentropy`，基线 `41bffcf`）

---

## 1. 基线 vs 终态对比（2026-12-02，基线 `41bffcf` → 分支 `refactor/arch-deentropy`）

| 指标 | 基线状态 (`41bffcf`) | 终态结果 |
|---|---|---|
| `src/` 文件数（ts/tsx） | 164（含平行 `src/utils/` 与死文件） | 182（按职责收敛，0 死文件、0 `src/utils/`） |
| 单元测试（`npm test`） | 70 suites / 384 tests 通过 | **74 suites / 401 tests** 全部通过（含架构守卫契约测试） |
| `npm run lint` | 1 warning (`index-level-picker.tsx:68`) | **0 errors, 0 warnings** |
| `npx tsc --noEmit`（pnpm 严格模式） | **失败（24 errors）**：`@ant-design/icons` & `dayjs` 幽灵依赖 + 3 测试类型错误 | **0 errors** |
| `next build`（pnpm 严格模式） | **失败**：幽灵依赖阻塞编译 | **17/17 静态页构建全绿**；Family 路由首屏 JS 下降 **~60 kB**（566→506 / 504→443 / 487→426 kB），Sunburst 下降 **36 kB** |
| 架构守卫（`npm run check:arch`） | 无 | **TypeScript AST 扫描 182 文件，0 项违规**（零循环、零跨层、零域越界、零幽灵依赖、零散落 `process.env`、零 `any`、零 `window.confirm`、零 `src/utils/`） |
| 循环依赖 | **1 处** (`index-essays.ts <-> a500-essays.ts`) | **0** |
| 跨层依赖违规 | **2 处** (`types -> lib`, `components -> app`) | **0** |
| `process.env` 散落读取 | **9 处**（5 个文件） | **唯一权威来源** `src/lib/config/env.ts` |
| 最大单文件（TS/TSX） | `index-level-chart.tsx` (1271行)、`grid/page.tsx` (1165行)、`index-level-tracker.tsx` (832行)、`family-ledger-page.tsx` (778行) | 均已按高内聚边界拆分（纯引擎/Hook/视图解耦） |

---

## 2. 批次进度追踪

| 批次 | 主题 | 状态 | Commit | 验证结果 |
|---|---|---|---|---|
| **Batch 0** | 治理文档、工具链卫生（幽灵依赖/ESLint/TS）与架构守卫脚手架 | `done` | `7555d35` | lint/typecheck/arch/test(384)/build 全绿 |
| **Batch 1** | 消除循环依赖与跨层违规、收敛 Env/Auth/Error/Motion 基础设施 | `done` | `5e3b1d1` | 环/跨层/env 全部清零；Family/Sunburst 首屏 JS -36kB；71 suites/388 tests 全绿 |
| **Batch 2** | Supabase 仓储层与行情数据层归一（深模块 + 拆分家庭财务仓储） | `done` | `2c50946` | 仓储共性收口+家庭仓储模块化+枚举校验；72 suites/393 tests + build 全绿 |
| **Batch 3** | Sunburst 域收口至 `src/lib/sunburst/` 并删除 `src/utils/` 平行目录 | `done` | `3c268b7` | `src/utils/` 彻底移除并封禁回流；72 suites/393 tests + build 全绿 |
| **Batch 4** | Grid 领域模型归一、清理 legacy 冗余与迁移组件内纯逻辑 | `done` | `f7ec041` | 类型/工具/纯逻辑全部归拢 `lib/grid/`；O(N²) 优化为 O(N log N)；72 suites/393 tests 全绿 |
| **Batch 5** | Grid 页面与 Hook 状态所有权治理（拆分 1165 行 god page） | `done` | `b593713` | `grid/page.tsx` 缩减 >50%，拆出 3 个状态 Hook 与 `GridCalculatorView`；72 suites/393 tests 全绿 |
| **Batch 6** | Index-Levels 域归一与 Chart/Tracker 大组件拆分 | `done` | `93e9fa8` | 抽离 `trade-marks` / `chart-geometry` / `tracker-logic` / `useAsyncSeries`；73 suites/397 tests 全绿 |
| **Batch 7** | Family Finance UI 归一、共享 AuthGate、Shell 与 CSS Token 治理 | `done` | `5e3d100` | 共享 `family/layout.tsx` 门禁、修复全部坏 CSS Token/动画与弹窗规范；Family 首屏 JS 再降 25kB（累计 -60kB）；73 suites/397 tests 全绿 |
| **Batch 8** | API 路由可靠性加固（超时/缓存/去重）、架构契约测试与全量 E2E 验收 | `done` | `b34162a` | 超时保护+singleflight去重+缓存头+架构守卫进Jest；74 suites/400 tests + build 全绿 |
| **Batch 9** | 独立架构/Diff 复审（P0/P1/建议项）修复 + AST 架构守卫升级 + E2E 水合稳定化 | `done` | HEAD | 恢复按钮对比度与默认总预算、收口 `modal.confirm` 异常、升级 `check-architecture.mjs` 为 TS AST、消除 E2E 水合竞态；lint/typecheck/arch/test(401)/build/e2e(14) 全绿 |

---

## 3. 重复实现清单（Duplicate Implementation Inventory）

1. **环境变量读取与校验**（3 处）：`lib/supabase/client.ts`、`lib/supabase/server.ts`（死文件）、`app/auth/callback/route.ts` → 收口至 `src/lib/config/env.ts`。
2. **OAuth 跳转路径校验**（2 处）：`lib/supabase/auth.ts` 与 `app/auth/callback/route.ts` 逐行复制 `normalizeOAuthRedirectPath` → 统一复用。
3. **Ant Design 动效 Token**（3 处）：`antd-provider.tsx`、`grid-antd-provider.tsx` 与 `src/lib/motion.ts` 各自硬编码 → 抽纯常量模块 `src/lib/motion-tokens.ts`。
4. **错误文案提取**：`describeError` 在 `family-overview-page`、`family-policies-page`、`family-mental-accounts-panel`、`login-modal`、`use-grid-strategy-persistence`、`use-grid-strategy-trades` 被绕过 → 全仓收口。
5. **Supabase 仓储样板**：
   - `requireUserId` 重复 3 次（`family-finance-repository`、`grid-strategy-repository`、`grid-strategy-trade-repository`）
   - `mapPostgrestError` 重复 2 次（`grid-strategy-repository`、`grid-strategy-trade-repository`）
   - `parseClose`/`parseNav` + `SERIES_PAGE = 1000` 分页循环重复 3 次（`index-daily`、`etf-daily`、`fund-nav`）
   - 4 个基金代码（`004752`/`502010`/`022424`/`162412`）分散硬编码在 4 个文件中。
6. **Grid 类型与工具重复**：
   - `GridParams` 与 `GridStrategyParamsV2`（19 字段 100% 相同）、`GridType` 与 `GridLayerLabel`
   - `legsToGridRows` (`legacy-adapter.ts`) 与 `buildLegGridRowMap` (`grid-table-row-helpers.ts`)
   - `isRecord` 重复 3 次
   - `formatGridAmount` 与 `formatTradeAmount`
   - `getPriceDecimals` 在 `grid-validate-params.ts` 与 `BaseInfoConfig` 重复
   - `getDynamicScale` 在 `price-ladder.ts` 与 `GridStepConfig` 重复
   - 交易时间排序在 `grid-strategy-trade-stats.ts`、`grid-trade-journal.tsx`、`grid-strategy-trade-repository.ts` 重复 3 次。
7. **Index-Levels 重复**：
   - `essayHref` 重复 `quoteUrl`
   - 6 个 `*-trades.ts` 重复元组转对象 `.map`
   - `perDollar` 在 `cmb-fx.ts` 与 `cmb-fx-trades.ts` 重复
   - `snapTrades`（`index-level-chart.tsx`）重复 `withTradeMarks`（`media-etf-trades.ts`）
   - `niceStep`/坐标轴步进逻辑重复 3 次
   - 3 个异步序列 hook（`useCloseSeries`/`useFundSeries`/`useCmbFxSeries`）重复相同加载状态机
   - `sliceSpan` / `latestClose` 重复 `filterCloseSpan` / `pickLatestClose`。
8. **Sunburst 重复与平行目录**：
   - `src/utils/*`（全部 4 文件仅属于 Sunburst）与 `src/lib/sunburst/*` 平行并存
   - `formatTooltipLabel` 重复 `readNodeFields`；`formatAmountDisplay` 重复 `formatYuan`；`allocatedTotal` 与 `sumAllocatedAmount` 舍入口径不一致。
9. **Family Finance UI 重复**：
   - 3 个页面各自 `new FamilyFinanceRepository(createBrowserSupabaseClient())` + 相同静默刷新/错误吐司模板
   - 双重提交守卫 `saving + savingRef` 重复 3 次
   - 百分比格式化重复 5 处、`MM-DD` 日期格式化重复 2 处
   - `family-policies-page.tsx` 内联复制 `FamilyAmountVisibilityButton`
   - 7 处独立 `dynamic(() => import('@ant-design/charts'))` 封装与 3 套漂移色板。
10. **CSS / Token 重复与坏引用**：
    - `.ds-help-tooltip` 样式在 `grid.css` 与 `index-levels.css` 完整复制
    - `globals.css` 内 `prefers-reduced-motion` 全局 `*` 块重复 2 次；`.family-finance-header` 样式在 overview 与 ledger 重复定义
    - `index-levels.css` 存在 3 处逐字重复规则块。

---

## 4. 规范偏离清单（Norm Deviation Inventory）

1. **幽灵依赖**：直接 import `@ant-design/icons`（11 处）和 `dayjs`（9 处），未写入 `package.json`。
2. **未定义 CSS 变量与 Keyframes**：`fade-in`、`--duration-normal`、`--duration-fast`、`--ease-out-expo`、`--text`（家庭财务作用域未定义），其中 `.family-finance-page { animation: fade-in ... }` 实际覆盖并破坏了 `.motion-enter` 动效！
3. **`GridAntdProvider` 白字白底 Tooltip 陷阱**：同时设置 `colorBgSpotlight: '#ffffff'` 与 `colorTextLightSolid: '#ffffff'`。
4. **`HelpTooltip` 跨页失效与 shorthand 缺陷**：依赖 `.grid-shell, .index-levels` 与 `--foreground`，导致 `family-mental-accounts-panel` 绕过它使用原生 `<Tooltip>`；且 `[transition:color,opacity_...]` 导致 `color` 过渡时间为 0s。
5. **破坏性操作与错误反馈不一致**：`family-policies-page` 删除缺少 `try/catch` 与错误提示；`family-mental-accounts-panel` 与 `family-overview-page` 删除缺少规范 `okText`/`cancelText`；`family-overview-page` 重命名直接操作 `document.getElementById`。
6. **`grid-save-status-island.tsx`** 使用原生 `title` 属性而非 `DsTooltip`。
7. **`AuthGate` 按页挂载**：跨家庭财务子路由切换时重复卸载挂载、重复请求 `checkFamilyAccess()` RPC 并闪白。
8. **性能退化**：`computeStrategyTradeStats` 与 `GridTradeJournal` 存在 O(N²)/O(N² log N) 重复遍历；`TipBody` 每次 hover 全量扫描峰值。
9. **API 路由缺超时/缓存头不一致**：外部 `fetch`（中证 PE、天天基金、招行外汇）均无 timeout，`/api/index-levels/pe` 无 singleflight 并发去重，`/auth/callback` 缺 `Cache-Control: no-store`。

---

## 5. 待确认事项（需产品决策 / 重大架构变更 / 破坏性迁移）

> 完整逐项决策表（含涉及文件、现状风险、备选方案与勾选栏）已独立归档至 [pending-decisions.md](./pending-decisions.md)。以下为精简索引：

1. **[产品/数据兼容] 彻底移除 `GridRow` / `StressTest` legacy 结构与 `legacy-adapter.ts`**：
   - Supabase 表 `grid_strategies.result_snapshot` 存量 `schema_version = 1` 记录依赖 `gridData` 与 `stressTest` 字段。本次将保留读取兼容并统一运行时主路径，彻底移除需确认存量快照迁移策略或升级至 `schema_version = 2`。
2. **[跨仓/数据库] 家庭财务转账 (`transferLedgerAmount`) 与心理账户关联更新 (`upsertMentalAccount`) 的原子性**：
   - 当前为客户端多步 UPDATE/DELETE + 手工回滚，根治需在同级仓 `scheduled-tasks` 新增 Postgres RPC 函数（受 `.cursor/rules/dual-repo-data-boundary.mdc` 约束，本仓不建 SQL）。
3. **[跨仓/性能] `fetchLatestIndexCloses` / `fetchLatestEtfCloses` 的 N+1 查询**：
   - 当前对每个标的并发发一条 `limit(5/8)` 查询；若要改为单次查询，需在 `scheduled-tasks` 提供 Postgres RPC 或视图（如 `DISTINCT ON (code)`）。
4. **[产品决策] 未挂载的 3 个指数观察组件与 1 个家庭财务图表**：
   - `index-level-gauge.tsx`、`index-quote-ledger.tsx`、`index-strategy-cards.tsx`（以及 `docs/motion-system.md` 第 7 节 明确标注「保留不删」）；
   - `family-member-distribution-pie.tsx`（及 `lib/family-finance/member-distribution-pie.ts`，仅单测引用）；
   - `lib/index-levels/gauge.ts`（0 生产引用且与 `index-level-gauge.tsx` 几何不兼容）。
   - 本次尊重 `docs/motion-system.md` 边界保留已声明组件（仅修复其跨层违规），确认彻底废弃后可安全删除。
5. **[产品/域名决策] `isSettledAshareClose` 应用于非 A 股指数**：
   - `index-daily-repository.ts` 目前对 `index_daily_metrics` 中所有指数统一套用上海 15:00 收盘规则（含 `HSI.HI`、`HSHCI.HI`、`SPX.OTH`、`USDCNH.OTH`）。若改为按市场分别判定收盘时间（港股 16:00、美股次日凌晨等），需确认 `scheduled-tasks` 写入口径后联合调整。
6. **[安全/运维] 站内公开 API 路由（`/api/index-levels/*`）的分布式速率限制**：
   - `CLAUDE.md` 要求 API 有速率限制，但 Vercel Serverless 环境下进程内存限流不可靠，生产级限流需接入 Upstash/Vercel Edge Rate Limit 等基础设施决策。
7. **[产品体验] `/?auth_error=...` 错误反馈展示**：
   - `/auth/callback` 鉴权失败后会重定向至 `/?auth_error=missing_code|config|exchange`，目前首页未读取并展示对应提示，需确认首页是否展示登录失败 toast。
8. **[功能/清理] `budgetMode: 'auto'` / `totalBudget`、`currentPrice` 止损态、`atr20Pct` 预警**：
   - 网格引擎保留了相关计算分支，但当前 UI 已无入口传入。本次保留领域纯函数与对应单测，若确认产品永久下线可后续统一裁剪。
