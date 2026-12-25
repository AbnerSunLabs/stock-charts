---
description: 
alwaysApply: true
---

# [Stock-Charts] - Claude Code配置

## 1. 项目概览
- **项目描述**：当前项目主要是一个投研工具的集成网站，给用户提供一些工具从宏观层面了解自己的投资现状
- **技术栈**：Next.js 14 (App Router)、React 18、TypeScript 5、Ant Design 5、@ant-design/charts（Sunburst 等图表）、Tailwind CSS（Design Tokens 亮/暗主题）、Google Fonts（Outfit、DM Sans）、Jest + Playwright 测试、Vercel 部署；Supabase 负责共享行情只读查询与用户数据 CRUD，数据职责见 `.cursor/rules/dual-repo-data-boundary.mdc`
- **当前阶段**：开发阶段

## 2. 代码规范
### 通用规则
- 所有代码必须有类型注解
- 函数不超过50行，类不超过300行
- 禁止使用any类型（特殊情况需注释说明）

### 命名约定
- 文件名：kebab-case（如 user-service.ts）
- 类名：PascalCase（如 UserService）
- 函数/变量：camelCase（如 getUserById）
- 常量：UPPER_SNAKE_CASE（如 MAX_RETRY_COUNT）

### 文档要求
- 所有公共API必须有JSDoc/TSDoc注释
- 复杂业务逻辑必须有流程说明
- 使用中文注释，代码用英文

## 3. 安全规则
### 禁止行为
- 禁止在代码中硬编码敏感信息
- 禁止提交.env文件到仓库
- 禁止在日志中输出用户隐私数据

### 必须行为
- 所有输入必须验证和消毒
- API必须有速率限制

## 4. 测试要求
- 新功能必须覆盖单元测试，E2E测试
- 核心逻辑测试覆盖率>80%
- 集成测试必须覆盖主要用户流程

## 5. Git规范
### 分支命名
- feature/xxx：新功能
- fix/xxx：bug修复
- refactor/xxx：重构
- docs/xxx：文档更新

### 提交信息
格式：`<type>(<scope>): <description>`

类型：feat、fix、docs、style、refactor、test、chore

## 6. 项目特殊说明
- 所有代码改动走第 7 节「合并到 main 并推送」流程，不建 PR
- 交互规范：全站交互行为对照 Apple HIG，以 `docs/design/interaction-guidelines.md` 为准；表单与工具页视觉以 `docs/design/focus-colors-design-language.md` 为准，投研数据看板与图表视觉以 `/Users/abnersun/Downloads/code/iSkills-manage/rules/editorial-chart-design-language.md`（代码 Token 见 `src/lib/charts/sharp-chart-theme.ts`）为准，动效 token 以 `docs/motion-system.md` 为准
- 表单 UI：必填标签前加 `*` 并原位报错；禁止「可选/必选」文案；说明用线性问号图标 `CircleHelpIcon` 的 Tooltip（悬停/聚焦/点击，一句话），必需信息就地说明。详见 `.cursor/rules/form-field-chrome.mdc`
- 破坏性操作：预期内的丢失直接执行；可撤销的给「撤销」；不可撤销的先 `modal.confirm`，红色与默认按钮按是否用户本意区分。详见 `.cursor/rules/destructive-confirm.mdc`

## 7. 合并到 main 并推送（所有代码改动）

小改动直接在 `main` 上改；大改动在新建的 worktree 里做，分支按第 5 节命名（双仓场景同步建同名分支）。大小改动的划分、worktree 的合并与清理、代码审查的做法和轮次，都以共享规则 `/Users/abnersun/Downloads/code/iSkills-manage/AGENTS.md` 为准，本节不重复。

1. **推送前**：`.cursor/rules/verify-after-changes.mdc` 的自测和代码审查都已处置完毕，改动经用户验收确认。
2. **合并与推送**：worktree 里的改动合并进 `main`，推送 `main`。推送由本节授权，无需逐次确认；`dual-repo-branch-sync.mdc` 的「未经用户明确要求不 push」条款对本仓改动由本节覆盖。
3. **发布与核实**：推送后 Vercel 自动部署生产环境，等部署完成，打开线上页面核实这次改动的结果才算完成；GitHub 上由推送触发的测试和构建结果一并核对。
4. **收尾**：本地 `main` 同步（双仓场景两边一起切回 `main`）；汇报结果与挂账清单。

环境备注：本机访问 GitHub 可能需代理，push/gh 失败时先测直连，不通再探测本机代理端口（如 `127.0.0.1:7890`）用命令级代理重试（`git -c http.proxy=... push`），不写入全局配置。
