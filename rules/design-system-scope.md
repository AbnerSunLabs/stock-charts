# 全局设计规范的范围

- 用户要求项目通用设计语言或统一设计基调时，按视觉职责提炼布局、排版、空间、交互状态和组件规则，使其他业务页面可以直接复用。
- 现役视觉依据：表单与工具页以 `docs/design/focus-colors-design-language.md` 及配套核心 CSS 为准；数据看板与投研图表页以 `/Users/abnersun/Downloads/code/iSkills-manage/rules/editorial-chart-design-language.md`（代码 Token 见 `src/lib/charts/sharp-chart-theme.ts`）为准。现役交互依据是 `docs/design/interaction-guidelines.md`（对照 Apple HIG）；动效 token 以 `docs/motion-system.md` 为准。规范中不混入特定页面的数据字段、业务流程、路由、专用尺寸或操作语义。
- 参考页用于提取风格，不作为其他页面必须复制的内容模板。通用组件及 CSS 类名应表达视觉职责，页面业务约束留在页面文档中。
