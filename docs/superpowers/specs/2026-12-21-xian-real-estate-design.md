# 西安楼市数据看板 — 双仓表契约与设计规格

## 1. 目标与职责边界

在 `stock-charts` 投研工具中新增 `/view/real-estate`（侧栏入口「西安楼市」，**登录后可见**），按 **全国 → 城市 → 板块/土拍 → 小区** 的漏斗结构展示真实、无掺水的楼市数据：

- **`scheduled-tasks` 负责**：建表与迁移 SQL、RLS 授权策略、定时调度闹钟（周日 `10:00 / 11:00` 北京时间，不挂 A 股交易日闸门）、4 个官方源全量历史回填与增量同步、小区房小团成交初始数据导入。
- **`stock-charts` 负责**：`/view/real-estate` 页面与 Recharts 可视化、仅对 `authenticated` 用户的只读查询（`@supabase/supabase-js`），不内嵌任何外部数据源密钥或写入逻辑。

### 国家财政收支结构（含全国土地出让收支）

全国层首位展示「国家财政收支结构」年度桑基图（覆盖 2012–2025 年共 14 个完整年度，支持年份切换及「按税种与科目 / 按中央与地方」双视角）。桑基图采用左（资金来源：税收、非税、国有土地使用权出让收入及广义财政赤字/举债补口）→ 中（全国财政总盘，合并一般公共预算、政府性基金预算与国有资本经营预算）→ 右（全部财政支出科目）的三列守恒结构，完整吸收全国土地出让收入与支出数据。所有数据取自财政部国库司历年《年度财政收支情况》执行快报同口径；社会保险基金预算含一般公共预算对社保基金的财政补贴，为避免重复计算不直接叠加。数据随财政部全年财政收支发布核对并更新前端年度序列，每周同步任务继续处理数据库中的官方数据。

历年来源：[2012](https://gks.mof.gov.cn/tongjishuju/201301/t20130122_729462.htm)、[2013](https://gks.mof.gov.cn/tongjishuju/201401/t20140123_1038541.htm)、[2014](https://gks.mof.gov.cn/tongjishuju/201501/t20150130_1186487.htm)、[2015](https://gks.mof.gov.cn/tongjishuju/201601/t20160129_1661457.htm)、[2016](https://gks.mof.gov.cn/tongjishuju/201701/t20170123_2526014.htm)、[2017](https://gks.mof.gov.cn/tongjishuju/201801/t20180125_2800116.htm)、[2018](https://gks.mof.gov.cn/tongjishuju/201901/t20190123_3131221.htm)、[2019](https://gks.mof.gov.cn/tongjishuju/202002/t20200210_3467695.htm)、[2020](https://gks.mof.gov.cn/tongjishuju/202101/t20210128_3650522.htm)、[2021](https://gks.mof.gov.cn/tongjishuju/202201/t20220128_3785692.htm)、[2022](https://gks.mof.gov.cn/tongjishuju/202301/t20230130_3864368.htm)、[2023](https://gks.mof.gov.cn/tongjishuju/202402/t20240201_3928009.htm)、[2024](https://gks.mof.gov.cn/tongjishuju/202501/t20250124_3955083.htm)、[2025](https://gks.mof.gov.cn/tongjishuju/202601/t20260130_3982923.htm)。

## 2. 数据库表契约（Supabase `public` schema）

所有 5 张表均启用 RLS，收回 `anon` 全部权限，仅向 `authenticated` 授予 `SELECT`（写入仅通过 `scheduled-tasks` 的 `DATABASE_URL` / `postgres` 角色执行）。

### 2.1 `public.real_estate_nbs_70city`（国家统计局 70 城二手住宅价格指数）
- **主键**：`(ym, city)`
- **列**：
  - `ym text not null`（`YYYY-MM`，如 `2026-11`）
  - `city text not null`（城市名，如 `西安`、`北京`）
  - `all_mom numeric(6,2)`（全部面积环比，上月=100）
  - `all_yoy numeric(6,2)`（全部面积同比，上年同月=100）
  - `mid_mom numeric(6,2)`（90–144㎡ 环比，上月=100）
  - `mid_yoy numeric(6,2)`（90–144㎡ 同比，上年同月=100）
  - `base_year smallint not null`（基期年份：`2010 / 2015 / 2020 / 2025`，用于前端标注换基断点）
  - `published_date date`（统计局发布日期）
  - `source_url text not null`（当期统计局原表链接）
  - `created_at timestamptz not null default now()`
  - `updated_at timestamptz not null default now()`
- **口径说明**：仅覆盖市辖区不含县；二手住宅为重点与典型调查；第三列累计同比不入库以免误读为定基指数。

### 2.2 `public.real_estate_xian_zjj_monthly`（西安住建局存量房/二手住宅月度网签）
- **主键**：`(ym)`
- **列**：
  - `ym text not null primary key`（`YYYY-MM`）
  - `total_area_wan_sqm numeric(10,2)`（全市全部存量房网签面积，万㎡，含非住宅）
  - `res_units integer not null`（二手住宅网签套数）
  - `res_area_wan_sqm numeric(10,2) not null`（二手住宅网签面积，万㎡）
  - `published_date date`（住建局发布日期）
  - `source_url text not null`（当期月报链接）
  - `created_at timestamptz not null default now()`
  - `updated_at timestamptz not null default now()`
- **口径约束**：住宅套均面积只允许 `res_area_wan_sqm * 10000 / res_units`，严禁混用 `total_area_wan_sqm`。

### 2.3 `public.real_estate_lpr_monthly`（全国银行间同业拆借中心 LPR 月度报价）
- **主键**：`(ym)`
- **列**：
  - `ym text not null primary key`（`YYYY-MM`）
  - `published_date date not null`（报价日期，如 `2026-11-20`）
  - `lpr_1y numeric(5,2) not null`（1 年期 LPR，%）
  - `lpr_5y numeric(5,2) not null`（5 年期以上 LPR，%）
  - `source_url text not null`
  - `created_at timestamptz not null default now()`
  - `updated_at timestamptz not null default now()`

### 2.4 `public.real_estate_xian_land_deals`（西安市住宅及商住用地成交明细）
- **主键**：`(deal_date, parcel_code)`
- **列**：
  - `deal_date date not null`（成交公示日期）
  - `ym text not null`（`YYYY-MM`）
  - `parcel_code text not null`（宗地编号，合并出让按 `、` 拼接）
  - `district text not null`（区域，如 `高新区`、`未央区`、`浐灞国际港`）
  - `location text not null default ''`（宗地四至位置）
  - `land_use text not null default ''`（土地用途，仅保留含住宅/居住的用地）
  - `area_mu numeric(10,2) not null`（出让面积，亩）
  - `max_gfa_sqm numeric(12,1)`（规划最大地上建面，㎡；异常容积率时置空）
  - `deal_price_wan numeric(12,1) not null`（成交总价，万元）
  - `floor_price_yuan integer`（楼面价，元/㎡；`max_gfa_sqm` 为空时置空）
  - `buyer text not null default ''`（竞得人）
  - `source_url text not null`（西安公共资源交易中心成交公示链接）
  - `created_at timestamptz not null default now()`
  - `updated_at timestamptz not null default now()`

### 2.5 `public.real_estate_community_deals`（小区二手房成交记录）
- **主键**：`id bigserial primary key`
- **唯一约束**：`(source, community_name, deal_date, area_sqm, total_price_wan, layout)`（保证重复导入幂等）
- **列**：
  - `deal_date date not null`（月度汇总截图按当月月末占位）
  - `ym text not null`（`YYYY-MM`）
  - `community_name text not null`（小区录入名。页面将历史记录中的「天谷时代」统一显示为「中海天谷时代」）
  - `area_sqm numeric(6,1) not null`（建筑面积，㎡）
  - `total_price_wan numeric(8,1) not null`（成交总额，万元）
  - `unit_price_yuan integer not null`（单价，元/㎡）
  - `unit_price_approx boolean not null default true`（是否由万元/㎡换算的约数；精确单价截图为 `false`）
  - `layout text not null default ''`（户型，如 `3室2厅`）
  - `source text not null default '西安房小团'`（如 `西安房小团`、`软西成交档案`）
  - `created_at timestamptz not null default now()`
  - `updated_at timestamptz not null default now()`

### 2.6 `public.real_estate_community_rentals`（小区住宅租赁成交记录）
- **主键**：`id bigserial primary key`
- **权限**：启用 RLS，收回 `anon` 全部权限，仅向 `authenticated` 授予 `SELECT`
- **唯一约束**：`(source, community_name, deal_date, listing_id, area_sqm, deal_rent_yuan, floor_info)`（保证重复导入幂等）
- **列**：
  - `deal_date date not null`（月度汇总截图按当月月末占位）
  - `ym text not null`（`YYYY-MM`）
  - `community_name text not null`（小区标准名称，如 `中海天谷时代`）
  - `listing_id text not null default ''`（平台房源编号）
  - `area_sqm numeric(6,2) not null`（建筑面积，㎡，保留两位小数）
  - `list_rent_yuan integer`（挂牌月租金，元/月，可空）
  - `deal_rent_yuan integer not null`（实际成交月租金，元/月）
  - `layout text not null default ''`（户型，如 `3室2厅1厨2卫`）
  - `floor_info text not null default ''`（楼层信息，如 `中/26`）
  - `orientation text not null default ''`（朝向，如 `南/北`）
  - `source text not null default '链家/贝壳租赁'`
  - `created_at timestamptz not null default now()`
  - `updated_at timestamptz not null default now()`

## 3. 定时调度契约（`scheduled-tasks`）

- 复用 `test_alarm_slots.py` 中已有的周日 `10:00` 与 `11:00`（北京时间，UTC `0 2 * * 0` / `0 3 * * 0`）槽位：
  - `dispatch-xian-real-estate-1000`
  - `dispatch-xian-real-estate-1100`
- 调用 `private.dispatch_xian_real_estate()` → 触发 `.github/workflows/sync-xian-real-estate.yml`（不挂 A 股交易日闸门）。
- 判停逻辑：若当天（按上海日期 `meta->>'session_date'`）已存在成功的 `sync_runs`（`job_name = 'sync_xian_real_estate'`），周日 `11:00` 档自动跳过。
