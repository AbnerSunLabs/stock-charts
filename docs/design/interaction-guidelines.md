# 站点交互规范（对照 Apple HIG）

本规范是全站交互行为的依据，覆盖动效与反馈、弹层与模态、点击区域与输入、导航与层级、表单与破坏性操作五个方面。每条规则都对应 Apple Human Interface Guidelines（HIG）的原文，出处写成「页面 › 小节」。HIG 原文于 2026-12-17 从 developer.apple.com 取得。

与其他文档的分工：

- 视觉（颜色、字阶、间距、圆角）：[focus-colors-design-language.md](focus-colors-design-language.md)。
- 动效 token 与各状态的动效参数：[../motion-system.md](../motion-system.md)。本规范只规定动效「何时用、何时不用」。
- 本规范与上述文档冲突时，以本规范为准，并回头修正那份文档。

## 零、平台口径

HIG 按设备分 iOS（触控、窄屏）与 macOS（指针、宽屏）。Web 端按下面两条映射，不按设备类型或 UA 判断（Layout › Size classes："Determine layout based on size classes, not device type or orientation."）：

| 差异类型 | 判断条件 | 口径 |
| --- | --- | --- |
| 布局（导航形态、弹层形态、按钮排布） | 视口宽度 720px | ≥720px 按 macOS / iPadOS 常规宽度；<720px 按 iOS 紧凑宽度 |
| 输入（点击区域、悬停、按压强度） | `@media (pointer: coarse)` / `(hover: hover)` | 粗指针按 iOS；精确指针按 macOS |

- 两种口径只在必要处区分，功能不因宽窄或输入方式而缺失（Layout › Size classes："Don't change your app's functionality based on the space it occupies."）。
- 尺寸换算按 1pt ≈ 1 CSS px。这是本站的换算约定，HIG 原文没有。
- 不照搬的 HIG 内容见文末「不照搬清单」。

## 一、动效与反馈

### 动效

1. **动效要说明状态变化，说不清解释的是什么就不加。** 出处：Motion › Best practices，"Don't add motion for the sake of adding motion."
2. **重要信息不能只靠动效传达。** 关闭动效后信息不能变少：数值更新的微闪旁边必须有数值本身的变化，保存成功的对勾要配文字。出处：Motion › Best practices，"avoid using it as the only way to communicate important information"。
3. **从哪里出现，就回到哪里。** 右侧抽屉向右退出；下拉菜单和 Popover 从触发点展开，收回到触发点。出处：Motion › Providing feedback。
4. **高频交互不做位移和缩放。** 表格行悬停、筛选、排序、分页、输入框聚焦只过渡颜色；数据局部刷新不重播入场动画；表格行不做错峰入场。出处：Motion › Providing feedback，"generally avoid adding motion to UI interactions that occur frequently"。
5. **反馈动效只做一拍。** 按压、选中、保存成功不叠多段动画。出处：Motion › Providing feedback，"Aim for brevity and precision in feedback animations."
6. **动效可以被打断。** 退场过程中再次打开要立即生效；入场过程中按钮可以点；用户开始滚动或输入时，程序发起的滚动立即放弃。出处：Motion › Providing feedback，"Let people cancel motion."
7. **减少动态效果时，位移改成淡入淡出，而不是全部归零。** `prefers-reduced-motion: reduce` 下：
   - 去掉位移、缩放、模糊过渡和弹簧回弹；
   - 保留 `opacity` 过渡，让出现和消失仍有提示；
   - 停掉自动播放和循环的动画（骨架扫光、背景漂移、水波）。

   出处：Accessibility › Cognitive，"Replacing transitions in x-, y-, and z-axes with fades"、"Avoiding animating into and out of blurs"、"Tightening animation springs to reduce bounce effects"。
8. **不做快速闪烁。** 行情变动不闪红绿背景。出处：Accessibility › Cognitive，"Be cautious with fast-moving and blinking animations."

### 反馈

9. **打扰程度和信息的重要性匹配。** 状态信息就近放在对象旁边，常驻显示（「未保存」、更新时间）；`message` 只用于看漏了也无妨的提示；只有可能丢失数据时才打断用户。出处：Feedback › Best practices。
10. **日常操作成功不弹提示，失败必须说。** 成功优先用原地变化（按钮变「已保存」、行消失）；不用 `modal.success` / `modal.info` 报告结果。出处：Feedback › Best practices，"people typically expect their action or task to succeed, they only need to know when it doesn't"；Alerts › Best practices，"Avoid using an alert merely to provide information."
11. **操作做不了时说明原因。** 禁用的按钮配 Tooltip 写明原因（antd 中禁用的 Button 要外包 `<span>` 才能触发 Tooltip）。出处：Feedback › Best practices，"Show people when a command can't be carried out and help them understand why."
12. **错误提示不自动消失。** 需要用户读懂并处理的错误放在原位（字段下方、区块错误态、确认框正文），不要只用几秒后消失的 `message.error`。出处：Accessibility › Cognitive，"Minimize use of time-boxed interface elements"。

### 加载与进度

13. **先尽快显示东西。** 用与内容同高的骨架占位；加载中不能先闪一下空状态。出处：Loading › Best practices，"Show something as soon as possible."
14. **加载时别锁整页。** `Spin` 只包正在加载的区域，导航和筛选照常可用。出处：Loading › Best practices。
15. **能算出进度就显示进度。** 导出、批量导入这类能计数的任务用 `Progress`，不伪造进度；时长未知才用 `Spin`；同一任务从头到尾用同一种进度样式。出处：Progress indicators › Best practices，"When possible, use a determinate progress indicator."
16. **卡住了要说。** 超时就从骨架或 Spin 转成错误态，写明原因并给「重新加载」。出处：Progress indicators › Best practices，"If a process stalls for some reason, provide feedback"。
17. **长任务可以取消。** 生成、导出进行中旁边放「取消」（用 `AbortController` 中止请求）；取消会丢掉已有结果时，先确认。出处：Progress indicators › Best practices，"include a Cancel button"。
18. **加载文案写明对象。** 写「正在读取收盘数据…」，不写空泛的「加载中」；按钮内由用户触发的 loading 不另加文字说明。出处：Progress indicators › Best practices，"Avoid vague terms like loading or authenticating"。

### 材质

19. **毛玻璃（`backdrop-filter`）只用在少数悬浮的导航条或工具条上。** 文字多的弹层（确认框、Popover、Tooltip、侧栏）用近乎不透明的底色，先保证可读。出处：Materials › Liquid Glass，"Use Liquid Glass effects sparingly."

## 二、弹层与模态

本节的 HIG 名词对应：Alert → `modal.confirm`；Sheet → `Modal` / `Drawer`；Popover → `Popover`；Action sheet → 自定义按钮的确认框或底部 `Drawer`；Context menu / Menu → `Dropdown`。

### 何时用模态

1. **只在确有必要时才用模态。** 纯告知用 `message`、页内 `Alert` 或状态标签。出处：Modality › Best practices，"Present content modally only when there's a clear benefit."
2. **页面一加载不弹窗。** 首屏失败用区块错误态，不在 `useEffect` 里弹 `modal.error`。出处：Alerts › Best practices，"Avoid showing an alert when your app starts."
3. **模态任务要短。** 复杂、多层的流程做成独立路由页；弹层里确需分步时用 `Steps` 走直线。出处：Modality › Best practices；Sheets › Best practices，"For complex or prolonged user flows, consider alternatives to sheets."
4. **需要边调参数边看结果时，用不遮挡页面的面板。** 用 `Drawer mask={false}` 或常驻侧栏。带遮罩的面板就是模态，焦点必须圈在面板内。出处：Sheets › macOS，"Use a panel instead of a sheet if people need to repeatedly provide input and observe results."

### 打开与关闭

5. **弹层必须有标题，标题写明任务。** 写「编辑策略」，不写「提示」。出处：Modality › Best practices，"provide a title that names the modal view's task"。
6. **关闭方式要明显，并支持 Esc。** ≥720px：底部有「取消」，`keyboard` 保持开启。<720px：底部抽屉的顶栏左侧放「取消」，右侧放「完成」或「保存」。出处：Modality › Best practices；Alerts › Buttons；Sheets › iOS, iPadOS（2026-03 更新），"the Cancel button belongs on the leading edge of the top toolbar"。
7. **关闭会丢掉用户输入时，先确认；没改过就直接关。** 点遮罩、按 Esc、点关闭按钮走同一个拦截：`form.isFieldsTouched()` 为真时，给「放弃修改 / 继续编辑」（能保存时加「保存」）。出处：Modality › Best practices，"if closing the view could result in the loss of user-generated content"；Sheets › iOS, iPadOS。
8. **同一时间只开一层弹层。** Modal / Drawer 里不再打开 Modal / Drawer，要先关掉前一层；确认框可以盖在弹层上，但同一时间只有一个。出处：Sheets › Best practices，"close the first sheet before displaying the new one"；Modality › Best practices，"never want to display more than one alert at the same time"。
9. **确认框之上不再有其他浮层。** Tooltip、Popover 不能盖在打开的确认框上。出处：Popovers › Best practices，"Make sure nothing displays on top of a popover, except for an alert."
10. **关闭后焦点回到触发它的元素；触发元素已经不在（例如该行被删），焦点落到相邻的行。** 出处：Focus and selection › Best practices。

### 确认框（`modal.confirm`）

确认框的写法规则见第五节「破坏性操作」，那里同时覆盖删除与非删除的确认。

### 按钮组合（Modal / Drawer）

11. **有「完成」就配「取消」或「上一步」，三者不同时出现；「上一步」不关闭弹层。** 分步弹层：第一步「取消 + 下一步」，中间「上一步 + 下一步」，最后「上一步 + 完成」。出处：Sheets › Best practices，"Avoid showing all three buttons — Cancel, Done, and Back — together."
12. **用户主动操作后要给多个选择时，用操作列表而不是确认框。** 破坏性选项在最上，「取消」在最下，列表不滚动。≥720px 用确认框自定义 footer；<720px 用底部 `Drawer`。出处：Action sheets › Best practices，"Use an action sheet — not an alert — to offer choices related to an intentional action."

### Popover 与菜单

13. **Popover 只放少量内容，不遮挡触发元素，不嵌套；点另一个触发器时一次点击完成「关旧开新」。** 出处：Popovers › Best practices，"Never show a cascade or hierarchy of popovers"。
14. **点外部关闭 Popover 时保留已填内容，只有点「取消」才丢弃。** 出处：Popovers › Best practices，"Always save work when automatically closing a nonmodal popover."
15. **不用 Popover 做警告；窄屏不用 Popover。** 警告走确认框；<720px 时 Popover 的内容改用底部抽屉。出处：Popovers › Best practices；Popovers › iOS, iPadOS，"Avoid displaying popovers in compact views."
16. **下拉菜单（`Dropdown`）：**
    - 标签用动词；需要继续填写信息的项加「…」（如「重命名…」）；
    - 不可用的项置灰保留；
    - 用分隔线分组，常用项在前；
    - 同组图标要么全有要么全无；
    - 子菜单最多一层。

    出处：Menus › Labels、Icons、Submenus。
17. **行内「更多」菜单与右键菜单：** 只放当前对象最相关的少量操作；不可用的项直接隐藏；破坏性项放最后并标红（`danger: true`）；菜单里的操作在界面上也要有入口。<720px 没有右键，必须有可见的「更多」按钮。出处：Context menus › Best practices，"Hide unavailable menu items, don't dim them."

### Tooltip 与就地说明

18. **Tooltip 只说明鼠标指着的这一个控件，一句话写完。** HIG 上限是 60–75 个英文字符；写不下说明界面需要简化，或改用就地说明。不重复控件名，不解释标准控件怎么用。出处：Offering help › macOS, visionOS，"limit tooltip content to a maximum of 60 to 75 characters"。
19. **Tooltip 要悬停、键盘聚焦、点击都能打开。** HIG 只在 macOS / visionOS 提供悬停提示，iOS 没有悬停；Web 必须照顾触屏和键盘。现有 `HelpTooltip` 已是 `trigger={['hover','focus','click']}`。出处：Buttons › Content（Note）；Pointing devices › macOS，"don't add touch support for features that display static information, like tooltips"。
20. **完成任务必需的信息不放进 Tooltip。** 用户不看就会填错、操作错的说明，用就地说明（字段旁或区块内的一句提示）。出处：Offering help › Best practices，"an inline tip when you want to ensure that surrounding information is visible"。

## 三、点击区域与输入

### 尺寸与间距

1. **点击区域下限：**

   | 输入方式 | 默认 | 最小 |
   | --- | --- | --- |
   | 粗指针（`pointer: coarse`） | 44×44px | 28×28px |
   | 精确指针（`pointer: fine`） | 28×28px | 20×20px |

   出处：Accessibility › Mobility 尺寸表（iOS 44/28，macOS 28/20）。Buttons › Best practices 另写了不分输入方式的 44×44pt；本站把 44 作为触屏默认值，桌面按 macOS 表执行。antd `size="small"`（24px）只在精确指针下使用。
2. **纯图标按钮的点击区域大于图形本身。** 问号、编辑、删除这类图标统一包在 `<button>` 里，用 padding 撑到上表尺寸。出处：Buttons › macOS › Image buttons，"An image button's edges define its clickable area even when they aren't visible."
3. **控件之间留够距离。** 有边框或底色的控件之间约 12px；纯文字、纯图标的操作（如表格操作列里的「编辑 / 删除」）之间约 24px。出处：Accessibility › Mobility，"about 12 points of padding around elements that include a bezel"、"about 24 points"。
4. **工具栏里相邻按钮的点击区域连成一片。** 按钮之间的空隙用按钮自身 padding 填满，不留不可点的死区。出处：Pointing devices › Standard pointers and effects，"Create contiguous hit regions for custom bar buttons."

### 状态

5. **每个可点的控件都有按压态。** 自建按钮、分段项、表格操作链接都要有 `:active:not(:disabled)` 样式；缩放值统一用 `--motion-press-scale`。粗指针下按压反馈更明显，因为触屏没有悬停可以预告。出处：Buttons › Best practices，"Always include a press state for a custom button."；Motion（开篇，触控与触控板反馈强度不同）。
6. **悬停效果：** 只在 `(hover: hover)` 下生效；表格行和密集元素只变背景色，不缩放、不加阴影；不做纯装饰的悬停效果；悬停上浮只用于低频的大卡片入口。出处：Pointing devices › iPadOS › Customizing pointers，"scaling doesn't work well for a table row"、"Avoid creating gratuitous pointer and content effects."
7. **悬停才出现的必要操作，要有别的入口。** 同时放进行内「更多」菜单；无悬停设备上点击行即显示。出处：Pointing devices › macOS，"Make essential hidden controls available in a context menu."
8. **图表悬停显示数值，不显示操作说明。** 指针旁不跟「点击查看详情」之类的文字。出处：Pointing devices › Customizing pointers，"Avoid displaying instructional text with a pointer."

### 键盘与焦点

9. **所有功能只用键盘也能完成；Tab 顺序就是阅读顺序。** 不用正数 `tabindex`。出处：Accessibility › Speech，"Let people use the keyboard alone"；Focus and selection › iPadOS。
10. **一组控件内用方向键移动，Tab 在组与组之间跳。** antd 的 `Segmented`、`Radio.Group`、`Tabs`、`Menu` 自带；自建的分组控件照此实现。出处：Focus and selection › iPadOS。
11. **输入框用焦点环，列表和表格行用整行高亮；焦点环不能被滚动容器裁掉。** 在 `overflow: auto` 容器里，焦点环改用负 `outline-offset` 或内嵌阴影。出处：Focus and selection › Best practices，"use a focus ring for a text or search field, but use a highlight in a list or collection"。
12. **焦点不被程序擅自移走。** 只在打开或关闭弹层、删除当前条目时移动焦点（见第二节第 10 条）。出处：Focus and selection › Best practices，"Avoid changing focus without people's interaction."
13. **回车确认非破坏性的主操作，Esc 取消。** 表单提交按钮用 `htmlType="submit"`；自建浮层必须监听 Esc；监听回车时排除输入法组字（`e.nativeEvent.isComposing`）。出处：Buttons › Role；Keyboards › Standard keyboard shortcuts。
14. **不占用浏览器和系统的标准快捷键。** 不拦截 ⌘/Ctrl 加 F、S、Z、W、A、C、V、P；自定义快捷键只给最高频的操作，Mac 显示 ⌘、Windows 显示 Ctrl。出处：Keyboards › Custom keyboard shortcuts。

### 选择类控件

15. **开关、复选框、单选、下拉怎么选：** 需要强调的独立开关用 `Switch`；有层级的设置用 `Checkbox`（父项半选用 `indeterminate`）；互斥选项超过约 5 个改用 `Select`。状态不能只靠颜色表达。出处：Toggles › Best practices、macOS；Toggles › Radio buttons。
16. **分段选择器（`Segmented`）：** 宽屏不超过 5–7 段，窄屏不超过 5 段；文字和图标不混用；标签用名词；不把「执行动作」放进表示选中的分段器；主内容区的视图切换用 `Tabs`。出处：Segmented controls › Best practices、macOS。
17. **折叠控件的标签写明折叠的是什么。** 写「展开高级参数」，不只写「展开」；收起时箭头朝右，展开时朝下；触发元素带 `aria-expanded`。出处：Disclosure controls，"Make sure your labels indicate what is disclosed or hidden"。

## 四、导航与层级

### 导航

1. **导航只用来导航，不放操作。** 侧栏菜单和页内 `Tabs` 只放入口；「新建」「导出」放页头右侧。出处：Tab bars › Best practices，"Use a tab bar to support navigation, not to provide actions."
2. **切换分区时保留各分区的状态。** 包括搜索词、排序、滚动位置、展开的行。页内 `Tabs` 不按条件渲染，保持 antd 默认的 `destroyInactiveTabPane={false}`；值得分享的状态写进 URL 查询参数。出处：Tab bars（概述），"preserving the current navigation state within each section"。
3. **主导航一直可见，只有弹层可以临时盖住它。** 出处：Tab bars › Best practices，"Make sure the tab bar is visible when people navigate to different sections of your app."
4. **导航项不禁用、不隐藏；分区没有内容时，进页面后说明原因并给出下一步。** 例外：有访问控制的私有分区（如家庭财务允许名单），对无权用户可以隐藏入口。出处：Tab bars › Best practices，"Don't disable or hide tab bar buttons, even when their content is unavailable."
5. **导航项都带文字标签。** 侧栏折叠成只剩图标时，用 Tooltip 补出文字，并保证当前所在分区一眼可辨。出处：Tab bars › Best practices。
6. **一级分区在窄屏不超过 5 个，不做「更多」溢出页。** 超出时用侧栏抽屉。出处：Tab bars › iPadOS，"aim for a default list of five or fewer"。
7. **角标只用于关键信息。** 不用 `Badge` 标「新功能」。出处：Tab bars › Best practices，"Reserve badges for critical information"。
8. **侧栏：≥720px 默认展开，可手动收起；跨过 720px 自动收成抽屉；最多两层；底部不放关键操作。** 出处：Sidebars › Best practices，"Avoid hiding the sidebar by default"、"show no more than two levels of hierarchy"；Sidebars › macOS。

### 页头与工具栏

9. **页头布局：** 左侧依次是返回、侧栏开关、标题；右侧放重要操作，任何宽度下都可见。出处：Toolbars › Item groupings。
10. **每个操作组只有一个主操作，放在最右。** 同组只有一个 `type="primary"`。出处：Toolbars › Actions，"Only specify one primary action, and put it on the trailing side of the toolbar."
11. **操作不塞满：** 变窄时先定好哪些项收进「更多」（`MoreOutlined` 触发的 `Dropdown`），重要项不收；操作分组不超过 3 组。出处：Toolbars › Best practices、Item groupings。
12. **每页都有简短标题（约 15 字以内），浏览器标题以页面名开头，不只写站名。** 出处：Toolbars › Titles，"Don't title windows with your app name."
13. **返回和关闭用标准图标，不写「返回」「关闭」文字；返回沿层级回退。** 图标按钮带 `aria-label`。出处：Toolbars › Navigation，"don't use a text label that says Back or Close"。

### 滚动

14. **不嵌套同方向的滚动容器。** 页面纵向滚动时，`Table` 只设 `scroll.x`，不设 `scroll.y`。出处：Scroll views › Best practices，"Avoid putting a scroll view inside another scroll view with the same orientation."
15. **让人看出还能滚。** 横向表格开启固定列阴影，或在边缘露出一部分内容。出处：Scroll views › Best practices。
16. **只有内容滚到吸顶元素下面时才显示分隔（阴影或渐隐），每个视图只一处；不做常驻装饰阴影。** 出处：Scroll views › Scroll edge effects，"Scroll edge effects aren't decorative."
17. **程序滚动只滚到必要的程度，只用于定位到选中项、出错字段。** 用 `scrollIntoView({ block: 'nearest' })`、表单 `scrollToFirstError`；不劫持滚轮和键盘滚动。出处：Scroll views › Best practices，"automatically scroll the content only as much as necessary"。

### 搜索、列表与表格

18. **搜索：** placeholder 写清搜索范围（「搜索策略名或代码」）；提供建议；展示搜索历史时必须能清除。出处：Searching › Best practices。
19. **层级导航中的当前项始终高亮。** 侧栏 `selectedKeys` 由路由推出。出处：Lists and tables › Best practices。
20. **列标题用名词，不加标点；行高不写死，放大字号时行能长高。** 出处：Lists and tables › Content；Layout › Adaptability。
21. **排序：点列头排序，再点同一列反向。** antd 默认三态循环（升序 → 降序 → 取消），按 HIG 设 `sortDirections={['ascend', 'descend', 'ascend']}`。出处：Lists and tables › macOS。
22. **能点进下一层的行，在行尾放 `RightOutlined`。** 出处：Lists and tables › iOS, iPadOS。

## 五、表单与破坏性操作

### 破坏性操作：确认还是撤销

按下表判断，从上往下取第一条命中的：

| 情形 | 做法 | HIG 依据 |
| --- | --- | --- |
| 丢失是预期结果且无持久化（清空筛选、删除未保存的草稿行、关闭没改过的表单） | 直接执行，不确认 | Feedback › Best practices，"don't warn people when data loss is the expected result" |
| 删除可撤销（软删除，或提交前有撤销窗口） | 直接执行，`message` 带「撤销」按钮 | Alerts › Best practices，"Avoid displaying alerts for common, undoable actions" |
| 删除不可撤销 | 先 `modal.confirm` | Alerts › Best practices，"uncommon destructive action that they can't undo" |

- 本站目前没有撤销通道，已持久化数据的删除都按「不可撤销」处理。要做撤销需要软删除列（DDL 归 `scheduled-tasks`）或前端延迟提交，另开需求。
- 撤销要能预判结果并看到结果：按钮写「撤销」，提示写明对象（「已删除该笔流水」）；撤销后把恢复的行滚入视野并短暂高亮。出处：Undo and redo › Best practices。

### 确认框写法

1. **标题点明对象和动作，最多两行。** 「删除该笔流水？」，不写「提示」「错误」。出处：Alerts › Content。
2. **正文只写后果，不解释按钮。** 「该策略下 12 笔成交会一并删除」，不写「点击删除将……」。出处：Alerts › Content，"Avoid explaining alert buttons."
3. **确认按钮用动词，取消按钮固定叫「取消」。** 所有确认框（含非删除）都显式写 `okText`，不用默认的「确定」。出处：Alerts › Buttons，"Avoid using OK as the default button title unless the alert is purely informational."、"Always use the title “Cancel”"。
4. **按钮顺序：横排时「取消」在左、主操作在右；竖排时主操作在上、「取消」在下。** antd 默认 footer 已符合，不要自定义颠倒。出处：Alerts › Buttons，"place the default button on the trailing side of a row or at the top of a stack"。
5. **红色样式和默认按钮，按「是不是用户本意」区分：**

   | 情形 | 例子 | 写法 |
   | --- | --- | --- |
   | 用户主动选择的破坏 | 点了某一行的「删除」 | 不加 `danger`；保留回车确认（antd 默认焦点在确认按钮） |
   | 不是用户本意的破坏 | 连带删除其他记录、覆盖已有数据、关闭时丢弃未保存修改、批量删除 | `okButtonProps: { danger: true }`，`autoFocusButton: null`（任何按钮都不默认） |

   - 「取消」永远不设为默认按钮，所以不用 `autoFocusButton: 'cancel'`。
   - 出处：Alerts › Buttons，"Use the destructive style to identify a button that performs a destructive action people didn’t deliberately choose."、"you don’t want to make a Cancel button the default button. If you want to encourage people to read an alert and not just automatically press Return to dismiss it, avoid making any button the default button."
6. **警告图标少用。** 普通删除、覆盖不放警告图标（`icon: null`）；只有可能造成意外数据丢失时才保留。出处：Alerts › macOS，"Don’t use the symbol for tasks whose only purpose is to overwrite or remove data"。
7. **Esc 能取消。** 不给确认框设 `keyboard: false`。出处：Alerts › Buttons。
8. **确认框最多三个按钮。** 出处：Alerts › Content。

确认框在 React 中的写法（`App.useApp()`、消费返回值、按 ID 去重、失败保留弹窗）见 `.cursor/rules/destructive-confirm.mdc`。

### 表单

9. **必填项让人一眼知道。** 标签前加 `*`；提交时未填的必填项在字段原位报错，并滚动到第一个出错字段；分步流程中本步必填没填完时「下一步」不可用。出处：Entering data › Best practices，"make sure people understand that they must provide the required data before they can proceed"。
10. **placeholder 只放格式示例，不替代标签。** 写「如 510300」，`label` 照常保留；格式提示放 placeholder，不放进问号说明。出处：Text fields › Best practices；Writing › Best practices。
11. **校验时机：** 格式类字段（代码、日期、邮箱）离开字段时校验（`validateTrigger="onBlur"`）；长度、范围等约束输入中校验（antd 默认 `onChange`）。出处：Text fields › Best practices，"it’s best to validate when people switch to another field"；Entering data，"Dynamically validate field values."
12. **错误贴着字段显示，不指责用户，说明怎么改。** 用 `Form.Item` 原位显示，不用 `message.error` 报字段错误；写「请输入 6 位数字代码」，不写「格式错误」「无效」。出处：Writing › Best practices，"display it as close to the problem as possible, avoid blame, and be clear about what someone can do to fix it"。
13. **文案不用「我们」，不加语气词。** 写「无法加载内容」，不写「我们加载失败了」「哎呀」。出处：Writing › Best practices。
14. **数值用格式化，能选就不让人打字。** `InputNumber` 配 `precision` 和 `formatter`；窄屏加 `inputMode="decimal"`；标的代码优先用可搜索的 `Select` / `AutoComplete`；合理默认值预先填好。出处：Text fields；Entering data，"When possible, offer choices instead of requiring text entry."

### 按钮

15. **按钮文案用动词；异步操作在按钮内显示进行中。** `<Button loading>` 同时把文案换成「保存中…」。出处：Writing › Best practices；Buttons › iOS, iPadOS。
16. **每个视图只有一到两个醒目按钮；用样式区分主次，不用大小。** 出处：Buttons › Style，"Keep the number of prominent buttons to one or two per view."
17. **按钮的用途一眼可辨。** 删除入口不用容易被当成「关闭」的叉号，放进行内「更多」菜单或写明「删除」。出处：Buttons › Best practices；Modality › Best practices，"avoid including buttons that people might mistake for the button that dismisses"。

## 已知差距（代码待改）

下列差距来自旧动效文档的挂账和本次提炼时顺带发现的问题，未做逐页审计。修掉一条就删掉一条。

- 减少动态效果时，CSS token 与 antd 动效时长全部归零，没有保留淡入淡出；弹簧曲线与金额显隐的模糊没有单独退化（`globals.css`、`src/lib/motion-tokens.ts`）。
- 现有删除确认框一律 `danger: true`，未区分是否用户本意，也未处理 `autoFocusButton` 和警告图标。
- `HelpTooltip` 的 z-index 高于所有浮层，可能盖住确认框。
- `focus-colors-core.css` 的按压缩放为 0.96、悬停上移 4px，与 `--motion-press-scale` 和本规范不一致；普通按钮、分段项没有按压态。
- 按钮 40/36px、分段项 32px，在粗指针下低于 44px。
- 网格主 Tab 为条件渲染，切走再切回会重挂载看板，重拉收盘价并丢失搜索与排序状态。
- 旭日图生成后的自动滚动没有绑定「本次主动生成」，等待期间用户回到表单输入仍会被带走。
- 「E大怎么说」侧滑面板带遮罩，但没有焦点圈闭，背景 Tab 顺序仍可到达。
- 弹层退场窗口内离屏元素理论上仍可被 Tab 命中（未设 `inert`，等升级 React 19 后补）。
- 表格排序沿用 antd 默认的三态循环。
- 各 Modal / Drawer 关闭时是否检查未保存的修改，尚未核实。
- 加载失败与「成功为空」在网格看板、流水、家庭总览的数据层尚未完全区分，失败会落到空态。
- 点位页市盈率缺失时整图进入报错态，应降级为只画收盘线，图例标注「暂无市盈率」。
- 选中点位但无关联原文时，缺一句「该点位暂无关联原文」的就地说明。
- 家庭心理账户的删除入口是编辑旁的叉号，易被当成「关闭」，应移入「更多」菜单。

### 其他挂账（非交互规范范畴，从旧动效文档迁入，状态未复核）

- 家庭财务趋势图以金额显隐为 `key` 重挂载（规避 G2 轴文案更新时折线路径残留），切换时整图重建一次。
- 侧栏折叠时文字在过渡前半段会被轨宽裁切边缘（约 90ms 的中间帧）。
- 看板卡片级的「流水不可用」遮蔽：流水首载失败时单卡「已实现收益」仍按空流水计算。
- 盈亏色是否与涨跌色并轨（现为方向红涨绿跌、盈亏盈绿亏红两套并存），需要用户拍板。
- OAuth 回跳恢复待保存策略的暂存清理时机（取消命名后刷新即丢）需会话草稿单独设计。
- 金额格式全站统一表（千分位、两位小数、负号贴金额、缺值「—」）待逐列落实。
- 隐藏金额时家庭编辑表单中的已有余额仍为明文。

## 不照搬清单

以下 HIG 内容在本站不适用：

- **系统级能力：** Liquid Glass 的变体与系统材质、SF Symbols、系统强调色、Spotlight、Quick Look、Dynamic Island。Web 用项目自己的颜色 token 和 `@ant-design/icons`。
- **原生手势：** 摇一摇撤销、三指撤销、Sheet 的高度档位与下滑关闭、iOS 大标题随滚动收缩、tab bar 滚动最小化、下拉刷新作为主要刷新方式。Web 上会和页面滚动、浏览器地址栏冲突，或引起布局抖动。
- **macOS 专属：** 系统菜单栏与 Edit 菜单、确认框里的应用图标和「不再提示」勾选框（金融数据场景风险高）、每窗口一个的圆形帮助按钮、按钮标题加「…」表示打开新界面（本站「…」表示进行中）、可拖出的 Popover、Sheet 打开时可操作其他窗口。
- **其他平台：** watchOS、tvOS、visionOS 的尺寸与交互，游戏相关条目，触觉与声音反馈。
- **英文排版：** 标题大小写、冠词、click 与 tap 的用词区分。中文「点击」同时适用于鼠标和触屏。
