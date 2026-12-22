/**
 * 2012–2025 年全国财政收支完整年度数据集（财政部国库司《年度财政收支情况》执行快报口径）。
 * 覆盖一般公共预算、政府性基金预算（含国有土地使用权出让收支）与国有资本经营预算（2015 年起单列），
 * 所有金额单位为「亿元」，同比为财政部官方公布值（%）。
 */

export const FISCAL_DATA_SOURCE = 'https://gks.mof.gov.cn/tongjishuju/';

export type FiscalTaxGroup = 'vat' | 'biz' | 'cit' | 'cons' | 'pit' | 'property' | 'other';
export type FiscalSpendGroup = 'livelihood' | 'infra' | 'tech' | 'debt' | 'other';

export interface FiscalTaxItem {
  /** 标准化税种名称 */
  name: string;
  /** 金额（亿元；出口退税作冲减收入处理，为负值） */
  amount: number;
  /** 官方公布同比（%） */
  yoy: number | null;
  /** 特殊同比文案（如“增长 2.8 倍”、“2018 年新开征”） */
  yoyLabel?: string;
  /** 桑基图聚合分组 */
  group: FiscalTaxGroup;
}

export interface FiscalExpenditureItem {
  /** 标准化支出科目名称 */
  name: string;
  /** 支出金额（亿元） */
  amount: number;
  /** 官方公布同比涨跌幅（%） */
  yoy: number;
  /** 语义分组（用于桑基图配色） */
  group: FiscalSpendGroup;
}

export interface AnnualFiscalRecord {
  year: number;
  /** 财政部国库司当年《财政收支情况》原文链接 */
  sourceUrl: string;
  revenue: {
    general: {
      total: number;
      yoy: number;
      central: number;
      centralYoy: number;
      local: number;
      localYoy: number;
      taxTotal: number;
      taxYoy: number;
      nonTaxTotal: number;
      nonTaxYoy: number;
      taxItems: FiscalTaxItem[];
    };
    fund: {
      total: number;
      yoy: number;
      central: number;
      centralYoy: number;
      local: number;
      localYoy: number;
      /** 国有土地使用权出让收入（亿元） */
      landRevenue: number;
      landRevenueYoy: number;
    };
    soe: {
      total: number;
      yoy: number;
      central: number;
      centralYoy: number;
      local: number;
      localYoy: number;
    } | null;
  };
  expenditure: {
    general: {
      total: number;
      yoy: number;
      central: number;
      centralYoy: number;
      local: number;
      localYoy: number;
      items: FiscalExpenditureItem[];
    };
    fund: {
      total: number;
      yoy: number;
      central: number;
      centralYoy: number;
      centralYoyLabel?: string;
      local: number;
      localYoy: number;
      /** 国有土地使用权出让收入相关支出（2019 年快报仅公布同比，置 null） */
      landSpend: number | null;
      landSpendYoy: number;
    };
    soe: {
      total: number;
      yoy: number;
      central: number;
      centralYoy: number;
      local: number;
      localYoy: number;
    } | null;
  };
}

/** 2012–2025 年全国财政收支年度完整记录（按年份升序）。 */
export const ANNUAL_FISCAL_DATA: AnnualFiscalRecord[] = [
  {
    "year": 2012,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201301/t20130122_729462.htm",
    "revenue": {
      "general": {
        "total": 117210,
        "yoy": 12.8,
        "central": 56133,
        "centralYoy": 9.4,
        "local": 61077,
        "localYoy": 16.2,
        "taxTotal": 100601,
        "taxYoy": 12.1,
        "nonTaxTotal": 16609,
        "nonTaxYoy": 17.5,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 26416,
            "yoy": 8.9,
            "group": "vat"
          },
          {
            "name": "营业税",
            "amount": 15748,
            "yoy": 15.1,
            "group": "biz"
          },
          {
            "name": "企业所得税",
            "amount": 19654,
            "yoy": 17.2,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 7872,
            "yoy": 13.5,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 5820,
            "yoy": -3.9,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 14796,
            "yoy": 9.1,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2783,
            "yoy": 8.7,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -10429,
            "yoy": 13.3,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 2874,
            "yoy": 3.9,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 2719,
            "yoy": 31.8,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 1542,
            "yoy": 26.1,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1621,
            "yoy": 50.7,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 3126,
            "yoy": 12.5,
            "group": "other"
          },
          {
            "name": "证券交易印花税",
            "amount": 304,
            "yoy": -30.8,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 2228,
            "yoy": 9.0,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 37517,
        "yoy": -9.3,
        "central": 3313,
        "centralYoy": 5.8,
        "local": 34204,
        "localYoy": -10.5,
        "landRevenue": 28517,
        "landRevenueYoy": -14.0
      },
      "soe": null
    },
    "expenditure": {
      "general": {
        "total": 125712,
        "yoy": 15.1,
        "central": 18765,
        "centralYoy": 13.6,
        "local": 106947,
        "localYoy": 15.3,
        "items": [
          {
            "name": "教育",
            "amount": 21165,
            "yoy": 28.3,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 12542,
            "yoy": 12.9,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 11903,
            "yoy": 19.8,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 9020,
            "yoy": 18.4,
            "group": "infra"
          },
          {
            "name": "交通运输",
            "amount": 8173,
            "yoy": 9,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 7199,
            "yoy": 12,
            "group": "livelihood"
          },
          {
            "name": "住房保障",
            "amount": 4446,
            "yoy": 16.4,
            "group": "livelihood"
          },
          {
            "name": "科学技术",
            "amount": 4429,
            "yoy": 15.7,
            "group": "tech"
          },
          {
            "name": "节能环保",
            "amount": 2932,
            "yoy": 11,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 2251,
            "yoy": 18.9,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 36069,
        "yoy": -9.7,
        "central": 2175,
        "centralYoy": 0.8,
        "local": 33894,
        "localYoy": -10.3,
        "landSpend": 28418,
        "landSpendYoy": -14.3
      },
      "soe": null
    }
  },
  {
    "year": 2013,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201401/t20140123_1038541.htm",
    "revenue": {
      "general": {
        "total": 129143,
        "yoy": 10.1,
        "central": 60174,
        "centralYoy": 7.1,
        "local": 68969,
        "localYoy": 12.9,
        "taxTotal": 110497,
        "taxYoy": 9.8,
        "nonTaxTotal": 18646,
        "nonTaxYoy": 12.1,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 28803,
            "yoy": 9.0,
            "group": "vat"
          },
          {
            "name": "营业税",
            "amount": 17217,
            "yoy": 9.3,
            "group": "biz"
          },
          {
            "name": "企业所得税",
            "amount": 22416,
            "yoy": 14.0,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 8230,
            "yoy": 4.5,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 6531,
            "yoy": 12.2,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 14003,
            "yoy": -5.4,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2630,
            "yoy": -5.5,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -10515,
            "yoy": 0.8,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 3844,
            "yoy": 33.8,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 3294,
            "yoy": 21.1,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 1719,
            "yoy": 11.5,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1808,
            "yoy": 11.6,
            "group": "property"
          },
          {
            "name": "车辆购置税",
            "amount": 2596,
            "yoy": 16.5,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 52239,
        "yoy": 39.2,
        "central": 4232,
        "centralYoy": 27.5,
        "local": 48007,
        "localYoy": 40.3,
        "landRevenue": 41250,
        "landRevenueYoy": 44.6
      },
      "soe": null
    },
    "expenditure": {
      "general": {
        "total": 139744,
        "yoy": 10.9,
        "central": 20472,
        "centralYoy": 9.1,
        "local": 119272,
        "localYoy": 11.3,
        "items": [
          {
            "name": "教育",
            "amount": 21877,
            "yoy": 3,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 14417,
            "yoy": 14.6,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 13228,
            "yoy": 9.7,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 11067,
            "yoy": 21.9,
            "group": "infra"
          },
          {
            "name": "交通运输",
            "amount": 9272,
            "yoy": 13.1,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 8209,
            "yoy": 13.3,
            "group": "livelihood"
          },
          {
            "name": "科学技术",
            "amount": 5063,
            "yoy": 13.7,
            "group": "tech"
          },
          {
            "name": "住房保障",
            "amount": 4433,
            "yoy": -1,
            "group": "livelihood"
          },
          {
            "name": "节能环保",
            "amount": 3383,
            "yoy": 14.2,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 2520,
            "yoy": 11.1,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 50116,
        "yoy": 37.9,
        "central": 2761,
        "centralYoy": 26.9,
        "local": 47355,
        "localYoy": 38.6,
        "landSpend": 40600,
        "landSpendYoy": 41.9
      },
      "soe": null
    }
  },
  {
    "year": 2014,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201501/t20150130_1186487.htm",
    "revenue": {
      "general": {
        "total": 140350,
        "yoy": 8.6,
        "central": 64490,
        "centralYoy": 7.1,
        "local": 75860,
        "localYoy": 9.9,
        "taxTotal": 119158,
        "taxYoy": 7.8,
        "nonTaxTotal": 21192,
        "nonTaxYoy": 13.5,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 30850,
            "yoy": 7.1,
            "group": "vat"
          },
          {
            "name": "营业税",
            "amount": 17782,
            "yoy": 3.2,
            "group": "biz"
          },
          {
            "name": "企业所得税",
            "amount": 24632,
            "yoy": 9.8,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 8907,
            "yoy": 8.2,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 7377,
            "yoy": 12.9,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 14424,
            "yoy": 3.0,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2843,
            "yoy": 8.1,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -11356,
            "yoy": 8.0,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 3986,
            "yoy": 3.7,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 3914,
            "yoy": 18.8,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 1993,
            "yoy": 15.9,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 2059,
            "yoy": 13.8,
            "group": "property"
          },
          {
            "name": "证券交易印花税",
            "amount": 667,
            "yoy": 42.0,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 54093,
        "yoy": 3.5,
        "central": 4097,
        "centralYoy": -3.3,
        "local": 49996,
        "localYoy": 4.1,
        "landRevenue": 42606,
        "landRevenueYoy": 3.2
      },
      "soe": null
    },
    "expenditure": {
      "general": {
        "total": 151662,
        "yoy": 8.2,
        "central": 22570,
        "centralYoy": 10.2,
        "local": 129092,
        "localYoy": 7.8,
        "items": [
          {
            "name": "教育",
            "amount": 22906,
            "yoy": 4.1,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 15913,
            "yoy": 9.8,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 14002,
            "yoy": 4.9,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 12884,
            "yoy": 15.4,
            "group": "infra"
          },
          {
            "name": "交通运输",
            "amount": 10371,
            "yoy": 10.9,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 10086,
            "yoy": 9.8,
            "group": "livelihood"
          },
          {
            "name": "科学技术",
            "amount": 5254,
            "yoy": 3.4,
            "group": "tech"
          },
          {
            "name": "住房保障",
            "amount": 4968,
            "yoy": 10.9,
            "group": "livelihood"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 2683,
            "yoy": 5.5,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 51388,
        "yoy": 1.8,
        "central": 2964,
        "centralYoy": 7.4,
        "local": 48424,
        "localYoy": 1.4,
        "landSpend": 41202,
        "landSpendYoy": 0.8
      },
      "soe": null
    }
  },
  {
    "year": 2015,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201601/t20160129_1661457.htm",
    "revenue": {
      "general": {
        "total": 152217,
        "yoy": 8.4,
        "central": 69234,
        "centralYoy": 7.4,
        "local": 82983,
        "localYoy": 9.4,
        "taxTotal": 124892,
        "taxYoy": 4.8,
        "nonTaxTotal": 27325,
        "nonTaxYoy": 28.9,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 31109,
            "yoy": 0.8,
            "group": "vat"
          },
          {
            "name": "营业税",
            "amount": 19313,
            "yoy": 8.6,
            "group": "biz"
          },
          {
            "name": "企业所得税",
            "amount": 27125,
            "yoy": 10.1,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 10542,
            "yoy": 18.4,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 8618,
            "yoy": 16.8,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 12517,
            "yoy": -13.2,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2555,
            "yoy": -10.2,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -12867,
            "yoy": 13.3,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 3899,
            "yoy": -2.6,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 3832,
            "yoy": -2.1,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2142,
            "yoy": 7.5,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 2097,
            "yoy": 1.9,
            "group": "property"
          },
          {
            "name": "证券交易印花税",
            "amount": 2553,
            "yoy": null,
            "group": "other",
            "yoyLabel": "增长 2.8 倍"
          },
          {
            "name": "车辆购置税",
            "amount": 2793,
            "yoy": -3.2,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 42330,
        "yoy": -21.8,
        "central": 4112,
        "centralYoy": 0.1,
        "local": 38218,
        "localYoy": -23.6,
        "landRevenue": 32547,
        "landRevenueYoy": -21.4
      },
      "soe": {
        "total": 2560,
        "yoy": 27.5,
        "central": 1613,
        "centralYoy": 14.3,
        "local": 947,
        "localYoy": 58.8
      }
    },
    "expenditure": {
      "general": {
        "total": 175768,
        "yoy": 15.8,
        "central": 25549,
        "centralYoy": 13.2,
        "local": 150219,
        "localYoy": 16.3,
        "items": [
          {
            "name": "教育",
            "amount": 26205,
            "yoy": 8.4,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 19001,
            "yoy": 16.9,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 17242,
            "yoy": 16.9,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 15912,
            "yoy": 11.5,
            "group": "infra"
          },
          {
            "name": "交通运输",
            "amount": 12347,
            "yoy": 17.7,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 11916,
            "yoy": 17.1,
            "group": "livelihood"
          },
          {
            "name": "节能环保",
            "amount": 4814,
            "yoy": 26.2,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3067,
            "yoy": 9.3,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 42364,
        "yoy": -17.7,
        "central": 3024,
        "centralYoy": 2,
        "local": 39340,
        "localYoy": -18.9,
        "landSpend": 32895,
        "landSpendYoy": -18.5
      },
      "soe": {
        "total": 2079,
        "yoy": 3.2,
        "central": 1235,
        "centralYoy": -12.9,
        "local": 844,
        "localYoy": 41.8
      }
    }
  },
  {
    "year": 2016,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201701/t20170123_2526014.htm",
    "revenue": {
      "general": {
        "total": 159552,
        "yoy": 4.5,
        "central": 72357,
        "centralYoy": 4.7,
        "local": 87195,
        "localYoy": 4.2,
        "taxTotal": 130354,
        "taxYoy": 4.3,
        "nonTaxTotal": 29198,
        "nonTaxYoy": 5.0,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 40712,
            "yoy": 30.9,
            "group": "vat"
          },
          {
            "name": "营业税",
            "amount": 11502,
            "yoy": -40.4,
            "group": "biz"
          },
          {
            "name": "企业所得税",
            "amount": 28850,
            "yoy": 6.3,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 10217,
            "yoy": -3.1,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 10089,
            "yoy": 17.1,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 12781,
            "yoy": 2.0,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2603,
            "yoy": 1.7,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -12154,
            "yoy": -5.5,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 4300,
            "yoy": 10.3,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 2221,
            "yoy": 8.3,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 4212,
            "yoy": 9.9,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2256,
            "yoy": 5.3,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 2029,
            "yoy": -3.3,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 4034,
            "yoy": 3.8,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 2209,
            "yoy": -35.8,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 951,
            "yoy": -8.1,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 2674,
            "yoy": -4.2,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 46619,
        "yoy": 11.9,
        "central": 4178,
        "centralYoy": 2.6,
        "local": 42441,
        "localYoy": 12.9,
        "landRevenue": 37457,
        "landRevenueYoy": 15.1
      },
      "soe": {
        "total": 2602,
        "yoy": 2.0,
        "central": 1430,
        "centralYoy": -11.3,
        "local": 1172,
        "localYoy": 24.9
      }
    },
    "expenditure": {
      "general": {
        "total": 187841,
        "yoy": 6.4,
        "central": 27404,
        "centralYoy": 7.3,
        "local": 160437,
        "localYoy": 6.2,
        "items": [
          {
            "name": "教育",
            "amount": 28056,
            "yoy": 6.8,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 21548,
            "yoy": 13.3,
            "group": "livelihood"
          },
          {
            "name": "城乡社区",
            "amount": 18605,
            "yoy": 17.1,
            "group": "infra"
          },
          {
            "name": "农林水",
            "amount": 18442,
            "yoy": 5.9,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 13154,
            "yoy": 10,
            "group": "livelihood"
          },
          {
            "name": "住房保障",
            "amount": 6682,
            "yoy": 4.3,
            "group": "livelihood"
          },
          {
            "name": "科学技术",
            "amount": 6568,
            "yoy": 12,
            "group": "tech"
          },
          {
            "name": "债务付息",
            "amount": 4991,
            "yoy": 40.6,
            "group": "debt"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3165,
            "yoy": 2.9,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 46852,
        "yoy": 11.7,
        "central": 2890,
        "centralYoy": -4.3,
        "local": 43962,
        "localYoy": 13,
        "landSpend": 38406,
        "landSpendYoy": 16.8
      },
      "soe": {
        "total": 2171,
        "yoy": 18.2,
        "central": 937,
        "centralYoy": -6.8,
        "local": 1234,
        "localYoy": 48.5
      }
    }
  },
  {
    "year": 2017,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201801/t20180125_2800116.htm",
    "revenue": {
      "general": {
        "total": 172567,
        "yoy": 7.4,
        "central": 81119,
        "centralYoy": 7.1,
        "local": 91448,
        "localYoy": 7.7,
        "taxTotal": 144360,
        "taxYoy": 10.7,
        "nonTaxTotal": 28207,
        "nonTaxYoy": -6.9,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 56378,
            "yoy": 8.0,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 32111,
            "yoy": 11.3,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 10225,
            "yoy": 0.1,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 11966,
            "yoy": 18.6,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 15969,
            "yoy": 24.9,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2998,
            "yoy": 15.1,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -13870,
            "yoy": 14.1,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 4910,
            "yoy": 14.2,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 2604,
            "yoy": 17.3,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 4911,
            "yoy": 16.6,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2360,
            "yoy": 4.6,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1652,
            "yoy": -18.6,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 4362,
            "yoy": 8.1,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 2206,
            "yoy": -0.1,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 1353,
            "yoy": 42.3,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 3281,
            "yoy": 22.7,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 61462,
        "yoy": 34.8,
        "central": 3825,
        "centralYoy": 6.4,
        "local": 57637,
        "localYoy": 37.3,
        "landRevenue": 52059,
        "landRevenueYoy": 40.7
      },
      "soe": {
        "total": 2579,
        "yoy": -1.2,
        "central": 1244,
        "centralYoy": -13.0,
        "local": 1335,
        "localYoy": 13.2
      }
    },
    "expenditure": {
      "general": {
        "total": 203330,
        "yoy": 7.7,
        "central": 29859,
        "centralYoy": 7.5,
        "local": 173471,
        "localYoy": 7.7,
        "items": [
          {
            "name": "教育",
            "amount": 30259,
            "yoy": 7.8,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 24812,
            "yoy": 16,
            "group": "livelihood"
          },
          {
            "name": "城乡社区",
            "amount": 21255,
            "yoy": 15.6,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 14600,
            "yoy": 9.3,
            "group": "livelihood"
          },
          {
            "name": "科学技术",
            "amount": 7286,
            "yoy": 11,
            "group": "tech"
          },
          {
            "name": "债务付息",
            "amount": 6185,
            "yoy": 21.9,
            "group": "debt"
          },
          {
            "name": "节能环保",
            "amount": 5672,
            "yoy": 19.8,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3367,
            "yoy": 6.4,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 60700,
        "yoy": 32.7,
        "central": 2684,
        "centralYoy": 6.7,
        "local": 58016,
        "localYoy": 34.2,
        "landSpend": 51780,
        "landSpendYoy": 37.1
      },
      "soe": {
        "total": 2011,
        "yoy": -6.7,
        "central": 766,
        "centralYoy": -18.2,
        "local": 1245,
        "localYoy": 2.1
      }
    }
  },
  {
    "year": 2018,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/201901/t20190123_3131221.htm",
    "revenue": {
      "general": {
        "total": 183352,
        "yoy": 6.2,
        "central": 85447,
        "centralYoy": 5.3,
        "local": 97905,
        "localYoy": 7.0,
        "taxTotal": 156401,
        "taxYoy": 8.3,
        "nonTaxTotal": 26951,
        "nonTaxYoy": -4.7,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 61529,
            "yoy": 9.1,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 35323,
            "yoy": 10.0,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 10632,
            "yoy": 4.0,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 13872,
            "yoy": 15.9,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 16879,
            "yoy": 5.7,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2848,
            "yoy": -5.0,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -15913,
            "yoy": 14.7,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 5730,
            "yoy": 16.7,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 2889,
            "yoy": 10.9,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 5642,
            "yoy": 14.9,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2388,
            "yoy": 1.1,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1319,
            "yoy": -20.2,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 4840,
            "yoy": 11.0,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 2199,
            "yoy": -0.3,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 1630,
            "yoy": 20.4,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 3453,
            "yoy": 5.2,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 151,
            "yoy": null,
            "group": "other",
            "yoyLabel": "2018 年新开征"
          }
        ]
      },
      "fund": {
        "total": 75405,
        "yoy": 22.6,
        "central": 4033,
        "centralYoy": 4.2,
        "local": 71372,
        "localYoy": 23.8,
        "landRevenue": 65096,
        "landRevenueYoy": 25.0
      },
      "soe": {
        "total": 2900,
        "yoy": 9.8,
        "central": 1325,
        "centralYoy": 1.6,
        "local": 1575,
        "localYoy": 17.8
      }
    },
    "expenditure": {
      "general": {
        "total": 220906,
        "yoy": 8.7,
        "central": 32708,
        "centralYoy": 8.8,
        "local": 188198,
        "localYoy": 8.7,
        "items": [
          {
            "name": "教育",
            "amount": 32222,
            "yoy": 6.7,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 27084,
            "yoy": 9.7,
            "group": "livelihood"
          },
          {
            "name": "城乡社区",
            "amount": 22700,
            "yoy": 10.2,
            "group": "infra"
          },
          {
            "name": "农林水",
            "amount": 20786,
            "yoy": 9.9,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 15700,
            "yoy": 8.5,
            "group": "livelihood"
          },
          {
            "name": "交通运输",
            "amount": 11073,
            "yoy": 3.7,
            "group": "infra"
          },
          {
            "name": "科学技术",
            "amount": 8322,
            "yoy": 14.5,
            "group": "tech"
          },
          {
            "name": "债务付息",
            "amount": 7345,
            "yoy": 17.1,
            "group": "debt"
          },
          {
            "name": "节能环保",
            "amount": 6353,
            "yoy": 13,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3522,
            "yoy": 3.7,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 80562,
        "yoy": 32.1,
        "central": 3089,
        "centralYoy": 13.4,
        "local": 77473,
        "localYoy": 32.9,
        "landSpend": 69941,
        "landSpendYoy": 34.2
      },
      "soe": {
        "total": 2159,
        "yoy": 6.7,
        "central": 1025,
        "centralYoy": 32.4,
        "local": 1134,
        "localYoy": -9.2
      }
    }
  },
  {
    "year": 2019,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202002/t20200210_3467695.htm",
    "revenue": {
      "general": {
        "total": 190382,
        "yoy": 3.8,
        "central": 89305,
        "centralYoy": 4.5,
        "local": 101077,
        "localYoy": 3.2,
        "taxTotal": 157992,
        "taxYoy": 1.0,
        "nonTaxTotal": 32390,
        "nonTaxYoy": 20.2,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 62346,
            "yoy": 1.3,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 37300,
            "yoy": 5.6,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 12562,
            "yoy": 18.2,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 10388,
            "yoy": -25.1,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 15812,
            "yoy": -6.3,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2889,
            "yoy": 1.5,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -16503,
            "yoy": 3.7,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 6213,
            "yoy": 8.4,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 2988,
            "yoy": 3.5,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 6465,
            "yoy": 14.6,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2195,
            "yoy": -8.0,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1390,
            "yoy": 5.4,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 4821,
            "yoy": -0.4,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 2463,
            "yoy": 12.0,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 1822,
            "yoy": 11.8,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 3498,
            "yoy": 1.3,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 221,
            "yoy": 46.1,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 84516,
        "yoy": 12.0,
        "central": 4040,
        "centralYoy": 0.1,
        "local": 80476,
        "localYoy": 12.6,
        "landRevenue": 72584,
        "landRevenueYoy": 11.4
      },
      "soe": {
        "total": 3960,
        "yoy": 36.3,
        "central": 1636,
        "centralYoy": 23.3,
        "local": 2324,
        "localYoy": 47.2
      }
    },
    "expenditure": {
      "general": {
        "total": 238874,
        "yoy": 8.1,
        "central": 35115,
        "centralYoy": 6,
        "local": 203759,
        "localYoy": 8.5,
        "items": [
          {
            "name": "教育",
            "amount": 34913,
            "yoy": 8.5,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 29580,
            "yoy": 9.3,
            "group": "livelihood"
          },
          {
            "name": "城乡社区",
            "amount": 25681,
            "yoy": 16.1,
            "group": "infra"
          },
          {
            "name": "农林水",
            "amount": 22420,
            "yoy": 6.3,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 16797,
            "yoy": 10,
            "group": "livelihood"
          },
          {
            "name": "交通运输",
            "amount": 11413,
            "yoy": 1.2,
            "group": "infra"
          },
          {
            "name": "科学技术",
            "amount": 9529,
            "yoy": 14.4,
            "group": "tech"
          },
          {
            "name": "债务付息",
            "amount": 8338,
            "yoy": 12.6,
            "group": "debt"
          },
          {
            "name": "节能环保",
            "amount": 7444,
            "yoy": 18.2,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 4033,
            "yoy": 2.3,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 91365,
        "yoy": 13.4,
        "central": 3113,
        "centralYoy": 0.8,
        "local": 88252,
        "localYoy": 13.9,
        "landSpend": null,
        "landSpendYoy": 8.8
      },
      "soe": {
        "total": 2287,
        "yoy": 6.2,
        "central": 987,
        "centralYoy": -3.7,
        "local": 1300,
        "localYoy": 15.3
      }
    }
  },
  {
    "year": 2020,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202101/t20210128_3650522.htm",
    "revenue": {
      "general": {
        "total": 182895,
        "yoy": -3.9,
        "central": 82771,
        "centralYoy": -7.3,
        "local": 100124,
        "localYoy": -0.9,
        "taxTotal": 154310,
        "taxYoy": -2.3,
        "nonTaxTotal": 28585,
        "nonTaxYoy": -11.7,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 56791,
            "yoy": -8.9,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 36424,
            "yoy": -2.4,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 12028,
            "yoy": -4.3,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 11568,
            "yoy": 11.4,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 14535,
            "yoy": -8.1,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2564,
            "yoy": -11.2,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -13629,
            "yoy": null,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 7061,
            "yoy": 13.7,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 2842,
            "yoy": -4.9,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 6468,
            "yoy": 0.1,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2058,
            "yoy": -6.2,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1258,
            "yoy": -9.5,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 4608,
            "yoy": -4.4,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 3087,
            "yoy": 25.4,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 1755,
            "yoy": -3.7,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 3531,
            "yoy": 0.9,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 207,
            "yoy": -6.4,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 93489,
        "yoy": 10.6,
        "central": 3562,
        "centralYoy": -11.8,
        "local": 89927,
        "localYoy": 11.7,
        "landRevenue": 84142,
        "landRevenueYoy": 15.9
      },
      "soe": {
        "total": 4778,
        "yoy": 20.3,
        "central": 1786,
        "centralYoy": 9.1,
        "local": 2992,
        "localYoy": 28.1
      }
    },
    "expenditure": {
      "general": {
        "total": 245588,
        "yoy": 2.8,
        "central": 35096,
        "centralYoy": -0.1,
        "local": 210492,
        "localYoy": 3.3,
        "items": [
          {
            "name": "教育",
            "amount": 36337,
            "yoy": 4.4,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 32581,
            "yoy": 10.9,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 23904,
            "yoy": 4.4,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 19917,
            "yoy": -20,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 19201,
            "yoy": 15.2,
            "group": "livelihood"
          },
          {
            "name": "交通运输",
            "amount": 12195,
            "yoy": 3.2,
            "group": "infra"
          },
          {
            "name": "债务付息",
            "amount": 9829,
            "yoy": 16.4,
            "group": "debt"
          },
          {
            "name": "科学技术",
            "amount": 9009,
            "yoy": -4.9,
            "group": "tech"
          },
          {
            "name": "节能环保",
            "amount": 6317,
            "yoy": -14.1,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 4233,
            "yoy": 3.6,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 117999,
        "yoy": 28.8,
        "central": 2715,
        "centralYoy": -12.8,
        "local": 115284,
        "localYoy": 30.2,
        "landSpend": 76503,
        "landSpendYoy": 1
      },
      "soe": {
        "total": 2544,
        "yoy": 10.8,
        "central": 874,
        "centralYoy": -11.4,
        "local": 1670,
        "localYoy": 27.6
      }
    }
  },
  {
    "year": 2021,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202201/t20220128_3785692.htm",
    "revenue": {
      "general": {
        "total": 202539,
        "yoy": 10.7,
        "central": 91462,
        "centralYoy": 10.5,
        "local": 111077,
        "localYoy": 10.9,
        "taxTotal": 172731,
        "taxYoy": 11.9,
        "nonTaxTotal": 29808,
        "nonTaxYoy": 4.2,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 63519,
            "yoy": 11.8,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 42041,
            "yoy": 15.4,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 13881,
            "yoy": 15.4,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 13993,
            "yoy": 21.0,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 17316,
            "yoy": 19.1,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2806,
            "yoy": 9.4,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -18158,
            "yoy": 33.2,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 7428,
            "yoy": 5.2,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 3278,
            "yoy": 15.3,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 6896,
            "yoy": 6.6,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2126,
            "yoy": 3.3,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1065,
            "yoy": -15.3,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 5217,
            "yoy": 13.2,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 4076,
            "yoy": 32.0,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 2288,
            "yoy": 30.4,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 3520,
            "yoy": -0.3,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 203,
            "yoy": -1.9,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 98024,
        "yoy": 4.8,
        "central": 4088,
        "centralYoy": 14.8,
        "local": 93936,
        "localYoy": 4.5,
        "landRevenue": 87051,
        "landRevenueYoy": 3.5
      },
      "soe": {
        "total": 5180,
        "yoy": 8.5,
        "central": 2007,
        "centralYoy": 12.4,
        "local": 3173,
        "localYoy": 6.1
      }
    },
    "expenditure": {
      "general": {
        "total": 246322,
        "yoy": 0.3,
        "central": 35050,
        "centralYoy": -0.1,
        "local": 211272,
        "localYoy": 0.3,
        "items": [
          {
            "name": "教育",
            "amount": 37621,
            "yoy": 3.5,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 33867,
            "yoy": 3.4,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 22146,
            "yoy": -7.5,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 19450,
            "yoy": -2.5,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 19205,
            "yoy": -0.1,
            "group": "livelihood"
          },
          {
            "name": "交通运输",
            "amount": 11445,
            "yoy": -6.2,
            "group": "infra"
          },
          {
            "name": "债务付息",
            "amount": 10456,
            "yoy": 6.6,
            "group": "debt"
          },
          {
            "name": "科学技术",
            "amount": 9677,
            "yoy": 7.2,
            "group": "tech"
          },
          {
            "name": "节能环保",
            "amount": 5536,
            "yoy": -12.6,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3986,
            "yoy": -6.1,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 113661,
        "yoy": -3.7,
        "central": 3201,
        "centralYoy": 17.9,
        "local": 110460,
        "localYoy": -4.2,
        "landSpend": 77540,
        "landSpendYoy": 2.6
      },
      "soe": {
        "total": 2625,
        "yoy": 2.7,
        "central": 937,
        "centralYoy": 7.2,
        "local": 1688,
        "localYoy": 0.3
      }
    }
  },
  {
    "year": 2022,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202301/t20230130_3864368.htm",
    "revenue": {
      "general": {
        "total": 203703,
        "yoy": 0.6,
        "central": 94885,
        "centralYoy": 3.8,
        "local": 108818,
        "localYoy": -2.1,
        "taxTotal": 166614,
        "taxYoy": -3.5,
        "nonTaxTotal": 37089,
        "nonTaxYoy": 24.4,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 48717,
            "yoy": -23.3,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 43690,
            "yoy": 3.9,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 16699,
            "yoy": 20.3,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 14923,
            "yoy": 6.6,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 19995,
            "yoy": 15.4,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2860,
            "yoy": 1.9,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -16258,
            "yoy": null,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 5794,
            "yoy": -22.0,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 3590,
            "yoy": 9.5,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 6349,
            "yoy": -7.9,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2226,
            "yoy": 4.7,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1257,
            "yoy": 18.0,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 5075,
            "yoy": -2.7,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 4390,
            "yoy": 7.7,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 3389,
            "yoy": 48.1,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 2398,
            "yoy": -31.9,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 211,
            "yoy": 3.9,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 77879,
        "yoy": -20.6,
        "central": 4124,
        "centralYoy": 3.0,
        "local": 73755,
        "localYoy": -21.6,
        "landRevenue": 66854,
        "landRevenueYoy": -23.3
      },
      "soe": {
        "total": 5689,
        "yoy": 10.0,
        "central": 2343,
        "centralYoy": 17.2,
        "local": 3346,
        "localYoy": 5.5
      }
    },
    "expenditure": {
      "general": {
        "total": 260609,
        "yoy": 6.1,
        "central": 35570,
        "centralYoy": 3.9,
        "local": 225039,
        "localYoy": 6.4,
        "items": [
          {
            "name": "教育",
            "amount": 39455,
            "yoy": 5.5,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 36603,
            "yoy": 8.1,
            "group": "livelihood"
          },
          {
            "name": "卫生健康",
            "amount": 22542,
            "yoy": 17.8,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 22490,
            "yoy": 2.3,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 19415,
            "yoy": -0.2,
            "group": "infra"
          },
          {
            "name": "交通运输",
            "amount": 12025,
            "yoy": 5.3,
            "group": "infra"
          },
          {
            "name": "债务付息",
            "amount": 11358,
            "yoy": 8.7,
            "group": "debt"
          },
          {
            "name": "科学技术",
            "amount": 10023,
            "yoy": 3.8,
            "group": "tech"
          },
          {
            "name": "节能环保",
            "amount": 5396,
            "yoy": -3.2,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3905,
            "yoy": -2,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 110583,
        "yoy": -2.5,
        "central": 5544,
        "centralYoy": 76.8,
        "local": 105039,
        "localYoy": -4.7,
        "landSpend": 63736,
        "landSpendYoy": -17.8
      },
      "soe": {
        "total": 3395,
        "yoy": 29.5,
        "central": 1661,
        "centralYoy": 79.6,
        "local": 1734,
        "localYoy": 2.2
      }
    }
  },
  {
    "year": 2023,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202402/t20240201_3928009.htm",
    "revenue": {
      "general": {
        "total": 216784,
        "yoy": 6.4,
        "central": 99566,
        "centralYoy": 4.9,
        "local": 117218,
        "localYoy": 7.8,
        "taxTotal": 181129,
        "taxYoy": 8.7,
        "nonTaxTotal": 35655,
        "nonTaxYoy": -3.7,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 69332,
            "yoy": 42.3,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 41098,
            "yoy": -5.9,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 16118,
            "yoy": -3.5,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 14775,
            "yoy": -1.0,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 19485,
            "yoy": -2.6,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2591,
            "yoy": -9.4,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -17122,
            "yoy": 5.3,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 5910,
            "yoy": 2.0,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 3994,
            "yoy": 11.2,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 5294,
            "yoy": -16.6,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2213,
            "yoy": -0.6,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1127,
            "yoy": -10.4,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 5223,
            "yoy": 2.9,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 3784,
            "yoy": -13.8,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 3070,
            "yoy": -9.4,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 2681,
            "yoy": 11.8,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 205,
            "yoy": -2.9,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 70705,
        "yoy": -9.2,
        "central": 4418,
        "centralYoy": 7.1,
        "local": 66287,
        "localYoy": -10.1,
        "landRevenue": 57996,
        "landRevenueYoy": -13.2
      },
      "soe": {
        "total": 6744,
        "yoy": 18.4,
        "central": 2264,
        "centralYoy": -3.4,
        "local": 4480,
        "localYoy": 33.6
      }
    },
    "expenditure": {
      "general": {
        "total": 274574,
        "yoy": 5.4,
        "central": 38219,
        "centralYoy": 7.4,
        "local": 236355,
        "localYoy": 5.1,
        "items": [
          {
            "name": "教育",
            "amount": 41242,
            "yoy": 4.5,
            "group": "livelihood"
          },
          {
            "name": "社会保障和就业",
            "amount": 39883,
            "yoy": 8.9,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 23967,
            "yoy": 6.5,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 22393,
            "yoy": -0.6,
            "group": "livelihood"
          },
          {
            "name": "城乡社区",
            "amount": 20530,
            "yoy": 5.7,
            "group": "infra"
          },
          {
            "name": "交通运输",
            "amount": 12206,
            "yoy": 1.3,
            "group": "infra"
          },
          {
            "name": "债务付息",
            "amount": 11829,
            "yoy": 4.2,
            "group": "debt"
          },
          {
            "name": "科学技术",
            "amount": 10823,
            "yoy": 7.9,
            "group": "tech"
          },
          {
            "name": "节能环保",
            "amount": 5633,
            "yoy": 4.1,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3960,
            "yoy": 1.2,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 101339,
        "yoy": -8.4,
        "central": 4851,
        "centralYoy": -12.5,
        "local": 96488,
        "localYoy": -8.2,
        "landSpend": 55407,
        "landSpendYoy": -13.2
      },
      "soe": {
        "total": 3345,
        "yoy": -1.5,
        "central": 1451,
        "centralYoy": -12.7,
        "local": 1894,
        "localYoy": 9.2
      }
    }
  },
  {
    "year": 2024,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202501/t20250124_3955083.htm",
    "revenue": {
      "general": {
        "total": 219702,
        "yoy": 1.3,
        "central": 100436,
        "centralYoy": 0.9,
        "local": 119266,
        "localYoy": 1.7,
        "taxTotal": 174972,
        "taxYoy": -3.4,
        "nonTaxTotal": 44730,
        "nonTaxYoy": 25.4,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 66672,
            "yoy": -3.8,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 40887,
            "yoy": -0.5,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 16532,
            "yoy": 2.6,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 14522,
            "yoy": -1.7,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 19177,
            "yoy": -1.6,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2443,
            "yoy": -5.7,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -19281,
            "yoy": 12.6,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 5170,
            "yoy": -12.5,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 4705,
            "yoy": 17.8,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 4869,
            "yoy": -8.0,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2425,
            "yoy": 9.6,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1368,
            "yoy": 21.5,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 5026,
            "yoy": -3.8,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 3427,
            "yoy": -9.5,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 2964,
            "yoy": -3.5,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 2430,
            "yoy": -9.4,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 246,
            "yoy": 19.7,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 62090,
        "yoy": -12.2,
        "central": 4734,
        "centralYoy": 7.2,
        "local": 57356,
        "localYoy": -13.5,
        "landRevenue": 48699,
        "landRevenueYoy": -16.0
      },
      "soe": {
        "total": 6783,
        "yoy": 0.6,
        "central": 2252,
        "centralYoy": -0.5,
        "local": 4531,
        "localYoy": 1.2
      }
    },
    "expenditure": {
      "general": {
        "total": 284612,
        "yoy": 3.6,
        "central": 40720,
        "centralYoy": 6.5,
        "local": 243892,
        "localYoy": 3.2,
        "items": [
          {
            "name": "社会保障和就业",
            "amount": 42114,
            "yoy": 5.6,
            "group": "livelihood"
          },
          {
            "name": "教育",
            "amount": 42076,
            "yoy": 2,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 27045,
            "yoy": 12.4,
            "group": "infra"
          },
          {
            "name": "城乡社区",
            "amount": 21742,
            "yoy": 5.9,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 20348,
            "yoy": -9.1,
            "group": "livelihood"
          },
          {
            "name": "债务付息",
            "amount": 12877,
            "yoy": 8.8,
            "group": "debt"
          },
          {
            "name": "交通运输",
            "amount": 12076,
            "yoy": -1.2,
            "group": "infra"
          },
          {
            "name": "科学技术",
            "amount": 11505,
            "yoy": 5.7,
            "group": "tech"
          },
          {
            "name": "节能环保",
            "amount": 5489,
            "yoy": -1.4,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3865,
            "yoy": -2.5,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 101478,
        "yoy": 0.2,
        "central": 4679,
        "centralYoy": -3.5,
        "local": 96799,
        "localYoy": 0.4,
        "landSpend": 50812,
        "landSpendYoy": -8.6
      },
      "soe": {
        "total": 3129,
        "yoy": -6.5,
        "central": 1515,
        "centralYoy": 4.4,
        "local": 1614,
        "localYoy": -14.9
      }
    }
  },
  {
    "year": 2025,
    "sourceUrl": "https://gks.mof.gov.cn/tongjishuju/202601/t20260130_3982923.htm",
    "revenue": {
      "general": {
        "total": 216045,
        "yoy": -1.7,
        "central": 93963,
        "centralYoy": -6.5,
        "local": 122082,
        "localYoy": 2.4,
        "taxTotal": 176363,
        "taxYoy": 0.8,
        "nonTaxTotal": 39682,
        "nonTaxYoy": -11.3,
        "taxItems": [
          {
            "name": "国内增值税",
            "amount": 68947,
            "yoy": 3.4,
            "group": "vat"
          },
          {
            "name": "企业所得税",
            "amount": 41304,
            "yoy": 1.0,
            "group": "cit"
          },
          {
            "name": "国内消费税",
            "amount": 16857,
            "yoy": 2.0,
            "group": "cons"
          },
          {
            "name": "个人所得税",
            "amount": 16187,
            "yoy": 11.5,
            "group": "pit"
          },
          {
            "name": "进口货物增值税、消费税",
            "amount": 18263,
            "yoy": -4.8,
            "group": "vat"
          },
          {
            "name": "关税",
            "amount": 2369,
            "yoy": -3.1,
            "group": "other"
          },
          {
            "name": "出口退税（冲减收入）",
            "amount": -21337,
            "yoy": 10.7,
            "group": "vat"
          },
          {
            "name": "契税",
            "amount": 4440,
            "yoy": -14.1,
            "group": "property"
          },
          {
            "name": "房产税",
            "amount": 5212,
            "yoy": 10.8,
            "group": "property"
          },
          {
            "name": "土地增值税",
            "amount": 4102,
            "yoy": -15.7,
            "group": "property"
          },
          {
            "name": "城镇土地使用税",
            "amount": 2551,
            "yoy": 5.2,
            "group": "property"
          },
          {
            "name": "耕地占用税",
            "amount": 1421,
            "yoy": 3.9,
            "group": "property"
          },
          {
            "name": "城市维护建设税",
            "amount": 5170,
            "yoy": 2.9,
            "group": "other"
          },
          {
            "name": "印花税",
            "amount": 4270,
            "yoy": 24.1,
            "group": "other"
          },
          {
            "name": "资源税",
            "amount": 2950,
            "yoy": -0.5,
            "group": "other"
          },
          {
            "name": "车辆购置税",
            "amount": 1972,
            "yoy": -18.8,
            "group": "other"
          },
          {
            "name": "环境保护税",
            "amount": 287,
            "yoy": 17.0,
            "group": "other"
          }
        ]
      },
      "fund": {
        "total": 57704,
        "yoy": -7.0,
        "central": 5056,
        "centralYoy": 6.8,
        "local": 52648,
        "localYoy": -8.2,
        "landRevenue": 41518,
        "landRevenueYoy": -14.7
      },
      "soe": {
        "total": 8547,
        "yoy": 25.8,
        "central": 3903,
        "centralYoy": 73.3,
        "local": 4644,
        "localYoy": 2.3
      }
    },
    "expenditure": {
      "general": {
        "total": 287395,
        "yoy": 1,
        "central": 43034,
        "centralYoy": 5.7,
        "local": 244361,
        "localYoy": 0.2,
        "items": [
          {
            "name": "社会保障和就业",
            "amount": 44416,
            "yoy": 6.7,
            "group": "livelihood"
          },
          {
            "name": "教育",
            "amount": 43417,
            "yoy": 3.2,
            "group": "livelihood"
          },
          {
            "name": "农林水",
            "amount": 23495,
            "yoy": -13.2,
            "group": "infra"
          },
          {
            "name": "卫生健康",
            "amount": 21446,
            "yoy": 5.7,
            "group": "livelihood"
          },
          {
            "name": "城乡社区",
            "amount": 20664,
            "yoy": -5,
            "group": "infra"
          },
          {
            "name": "债务付息",
            "amount": 13491,
            "yoy": 4.8,
            "group": "debt"
          },
          {
            "name": "科学技术",
            "amount": 12062,
            "yoy": 4.8,
            "group": "tech"
          },
          {
            "name": "交通运输",
            "amount": 11977,
            "yoy": -0.7,
            "group": "infra"
          },
          {
            "name": "节能环保",
            "amount": 5816,
            "yoy": 6.1,
            "group": "infra"
          },
          {
            "name": "文化旅游体育与传媒",
            "amount": 3946,
            "yoy": 2.2,
            "group": "tech"
          }
        ]
      },
      "fund": {
        "total": 112874,
        "yoy": 11.3,
        "central": 10984,
        "centralYoy": 130,
        "centralYoyLabel": "增长 1.3 倍",
        "local": 101890,
        "localYoy": 5.3,
        "landSpend": 47120,
        "landSpendYoy": -7.6
      },
      "soe": {
        "total": 2647,
        "yoy": -15.1,
        "central": 1263,
        "centralYoy": -16.6,
        "local": 1384,
        "localYoy": -13.7
      }
    }
  }
];
