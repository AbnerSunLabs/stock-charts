# 指数前十大持仓入库

「点位跟踪」页每只指数的「前十大持仓」不由网站现取。持仓由 `scheduled-tasks` 从中证、国证官网读出，写入共享表，本仓只读。恒生指数、恒生医疗、标普500 的官网接口不给权重，这三只暂不展示持仓；美元兑人民币没有持仓。

## 表 `index_top_holdings`

每只指数每个数据日十行，保留每日历史。当前 15 只：中证官网 14 只（000905、000922、399989、000991、000990、000942、000815、399971、000993、399975、930955、000300、000852、000510），国证官网 1 只（创业板R 399606）。创业板指 399006 和它成分相同，国证的接口又不回显是哪一只，所以国证这边只留创业板R。

| 列 | 类型 | 领域 |
| --- | --- | --- |
| `index_code` | text，非空 | 指数代码，带交易所后缀，外键到 `indices.code` |
| `as_of_date` | date，非空 | 官网给出的数据日，不用运行当天冒充 |
| `holding_rank` | smallint，非空 | 名次，1 到 10 |
| `security_code` | text，非空 | 证券代码 |
| `security_name` | text，非空 | 证券简称，去掉交易所用来对齐的空格 |
| `weight_pct` | numeric(6,2)，非空 | 官网公布的权重（%），大于 0、不超过 100 |
| `precise_weight` | double precision，可空 | 中证给的未取整权重，用来算前十合计；国证没有 |
| `industry_name` | text，可空 | 官网给出的行业 |
| `source` | text，非空 | `csindex` 或 `cnindex` |
| `created_at`、`updated_at` | timestamptz，非空 | 首次写入时间、最近写入时间 |

主键（`index_code`、`as_of_date`、`holding_rank`）。`anon` 与 `authenticated` 只读。本仓不建表、不写这张表。

同一只指数同一个数据日的十行是一条完整的快照，要同时满足：

- 名次 1 到 10 各一行，每行权重大于 0；
- 十行的 `source` 一致（一只指数只有一个来源）；
- 十行权重合计不超过 100%（每行保留两位小数，允许最多 0.05 的舍入误差）。

缺任何一条，网站都按没有数据处理，不出持仓区块。

## 网站怎么读

每次取一只指数最新一个数据日的十行：

```sql
select as_of_date, holding_rank, security_code, security_name,
       weight_pct, precise_weight, industry_name, source
from index_top_holdings
where index_code = $1
order by as_of_date desc, holding_rank asc
limit 10;
```

排序方向一降一升，主键用不顺手，建表时另建索引（`index_code`、`as_of_date desc`、`holding_rank asc`）。同一数据日的十行靠这一查询整体取回：最新一天不足十行、被前一天的行补足时，网站按没有数据处理，所以同步任务要把十行放在同一个事务里写。

## 同步

由 `scheduled-tasks` 的 `sync_index_top_holdings` 写入：读两家官网的十大权重，按上面快照的三条要求校验（正好十条、名次和权重合规、来源一致、合计不超过 100%）后，把同一只指数同一数据日的十行整批替换。单只失败只回滚这一只。

## 页面

持仓区块读这只指数最新一个数据日的十行，画成环形图、图例和「结构观察」卡片。

- 只为上面这 15 只请求。名单在 `src/lib/market/index-top-holdings.ts`，和 `scheduled-tasks` 的同步名单保持一致；名单里的指数在跟踪名单里新增或去掉时，测试会提示一并更新（创业板指这类「成分相同、只留一只」的在测试里单列）。
- 表里没有这只指数的行时不出这一块。
- 读取出错时只在区块里给出「重新加载」，不影响页面其他部分。
- 前十合计用 `precise_weight` 相加（国证用 `weight_pct`），中证指数能得到和官网一致的合计。
