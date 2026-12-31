# Stock-Charts 架构地图（Architecture Map）

> 本文档是 `stock-charts` 仓库的权威架构地图，描述业务域划分、分层依赖方向、状态所有权与标准技术方案。每次架构演进或新增核心模块时同步更新。

---

## 1. 产品域划分（Bounded Contexts）

本仓库为面向个人投研的 Next.js 14 (App Router) 集成网站，包含四个业务域与一层共享基础设施：

| 域 | 路由入口 | 核心业务职责 | 数据来源 |
|---|---|---|---|
| **Home / Shell** | `/` | 品牌首页、投研导航外壳、登录入口 | Supabase Auth（GitHub OAuth） |
| **Grid（网格交易策略）** | `/view/grid` | 网格档位与资金分配测算、策略对比图、策略云端持久化、组合看板（点击已关联指数的 ETF 名称可进入对应的点位跟踪页）、实盘交易流水与盈亏统计 | 纯函数计算 + Supabase `grid_strategies` / `grid_strategy_trades` / `etf_daily`（只读） |
| **Index-Levels（指数点位观察）** | `/view/index-levels` | 观察指数/ETF/联接基金/招行外汇收盘走势、历史买卖点标注、PE 估值叠层、前十大持仓环形图、观点摘录与随笔 | Supabase `index_daily_metrics` / `etf_daily` / `fund_nav_daily` / `index_top_holdings`（只读）+ 站内 API 代理（中证 PE、天天基金净值、招行外汇） |
| **Sunburst（资产仓位旭日图）** | `/view/sunburst` | 三级资产分类持仓占比计算、交互旭日图渲染与 PNG 导出 | 客户端内存计算（无持久化） |
| **Family Finance（家庭财务）** | `/view/family`, `/view/family/ledger`, `/view/family/policies`, `/view/family/mortgage` | 家庭成员管理、资产/负债记账与互转、净值趋势、心理账户目标、保单管理与组合贷房贷计算器（私密，需 AuthGate 允许名单） | Supabase `family_*` / `insurance_policies`（RLS + AuthGate） |

> 数据职责硬边界见 `.cursor/rules/dual-repo-data-boundary.mdc`：DDL / 第三方拉数 / 共享行情批量写入唯一归属同级仓 `scheduled-tasks`；本仓仅负责纯函数、UI、用户数据 CRUD 及共享行情只读查询。

---

## 2. 目标分层架构与单向依赖规则

```mermaid
flowchart TD
  App["src/app/ (Routes, Layouts, API Route Handlers)"] --> Components["src/components/ (UI Views & Presentational Components)"]
  App --> Hooks["src/hooks/ (Client State, Data Fetching & Orchestration)"]
  App --> Lib["src/lib/ (Pure Domain Logic, Config, Repositories, API Helpers)"]
  Components --> Hooks
  Components --> Lib
  Components --> Types["src/types/ (Canonical Domain Types & Contracts)"]
  Hooks --> Lib
  Hooks --> Types
  Lib --> Types
```

### 强制依赖约束（由 `scripts/check-architecture.mjs` 机器校验）
1. **无循环依赖**：`src/` 内任何模块之间禁止出现 import 环。
2. **严格单向分层**：
   - `src/types/**` → 仅可依赖 `src/types/**`
   - `src/lib/**` → 仅可依赖 `src/types/**`、`src/lib/**`（禁止反向依赖 `hooks` / `components` / `app`）
   - `src/hooks/**` → 仅可依赖 `src/types/**`、`src/lib/**`、`src/hooks/**`（禁止依赖 `components` / `app`）
   - `src/components/**` → 仅可依赖 `src/types/**`、`src/lib/**`、`src/hooks/**`、`src/components/**`（禁止依赖 `app`）
   - `src/app/**` → 可组合各层
3. **环境变量单一来源**：除 `src/lib/config/env.ts`（及 `next.config.mjs`）外，业务代码禁止直接读取 `process.env.*`（`NODE_ENV` 判定统一走配置/环境辅助函数）。
4. **安全与规范护栏**：
   - 禁止 `any` 类型注解与 `as any` 强转。
   - 禁止 `window.confirm` / `window.alert` / `window.prompt`（破坏性确认统一走 `App.useApp().modal.confirm`）。
   - 禁止在 `package.json` 未声明的幽灵依赖上直接 import。

---

## 3. 状态所有权地图（State Ownership Map）

| 状态域 | 权威所有者 | 存储/生命周期 | 说明 |
|---|---|---|---|
| **Auth 会话与允许名单** | `AuthGate`（挂载于 `src/app/view/family/layout.tsx`）、`useBrowserAuthUser`（投研外壳顶栏会话展示）+ `src/lib/supabase/auth.ts` | Supabase Auth Session | 家庭财务子路由共享同一 AuthGate，跨页切路由不重验；投研工具顶栏统一展示已登录账号 |
| **Grid 参数草稿（含动态网格开关/模式）** | `useGridParams` | React state（客户端） | 单一草稿源，避免 `page.tsx` 与 hook 拆分持态 |
| **Grid 计算结果与工作流** | `useGridCalculator` + `useGridStrategyPersistence` | React state + Supabase `grid_strategies` + `sessionStorage`（待保存草稿） | 策略列表与看板共享统一仓储与刷新节律 |
| **Grid 交易流水** | `useGridStrategyTrades` | Supabase `grid_strategy_trades` | 关联策略的实盘成交，同步供 `index-levels` 观察页读取 |
| **Grid URL 深链与主 Tab** | `useGridDeepLink` | URL query (`?tab=...&strategy=...`) | 深链解析与 tab 同步 |
| **Index-Levels 当前指数/区间/行情序列** | `IndexLevelTracker` + `useAsyncSeries` | URL/localStorage (`span`) + 异步行情拉取 | 统一加载/重试/取消状态机 |
| **Sunburst 持仓配置** | `src/app/(research)/view/sunburst/page.tsx` | 客户端 React state | 无后端持久化，纯函数派生占比树 |
| **Family Finance 业务数据** | `FamilyFinanceRepository` + 页面/共享数据 Hook | Supabase `family_*` / `insurance_policies` | 金额显隐由 `FamilyAmountVisibilityProvider` 统一控制 |

---

## 4. 标准技术方案清单（Canonical Implementations）

| 能力领域 | 唯一标准方案 | 备注 / 已淘汰或待清理方案 |
|---|---|---|
| **UI 组件与弹窗/提示** | Ant Design 5 + `App.useApp()`（`message` / `modal`） | 禁止静态 `message.*` 与 `window.confirm` |
| **表单必填与字段说明** | `*` 前缀 + `HelpTooltip` / `DsTooltip`（`src/components/shared/help-tooltip.tsx`） | 禁止「可选/必选」文案与原生 `title` tooltip |
| **动效与减动适配** | CSS `--motion-*` tokens（`globals.css`）+ `src/lib/motion-tokens.ts`（纯常量）+ `src/lib/motion.ts`（GSAP）+ `usePrefersReducedMotion` | 废除未定义的 `--duration-*` / `--ease-out-expo` / `fade-in` |
| **错误文案格式化** | `describeError`（`src/lib/describe-error.ts`） | 禁止业务层散落 `e instanceof Error ? e.message : ...` |
| **日期工具（Ant Design 兼容）** | `src/lib/antd-dayjs.ts` | 统一注册所需 dayjs 插件 |
| **Supabase 浏览器客户端与仓储基础能力** | `createBrowserSupabaseClient`（`src/lib/supabase/client.ts`）+ `src/lib/supabase/repository-helpers.ts` | 禁止各 Repository 重复实现鉴权、错误映射与分页循环 |
| **图表库** | 家庭财务/旭日图：`@ant-design/charts`；网格对比：`recharts`；指数点位：自研 SVG | 各域按可视化需求稳定选型，不混用 |
| **静态检查与验证** | `npm test` + `npm run lint` + `npm run typecheck` + `npm run check:arch` + `npm run build` + `npm run test:e2e` | 全部纳入 CI 与本地校验闭环 |
