'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Result, Spin } from 'antd';
import type { User } from '@supabase/supabase-js';

import { LoginModal } from '@/components/auth/login-modal';
import type { RealEstateDataset } from '@/lib/real-estate/types';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { fetchRealEstateDataset } from '@/lib/supabase/real-estate-repository';

import { CitySection } from './city-section';
import { CommunitySection } from './community-section';
import { LandSection } from './land-section';
import { NationalSection } from './national-section';
import './real-estate.css';

const SHORTCUT_ITEMS: Array<{ id: string; label: string }> = [
  { id: 'compareHeading', label: '西安与 70 城同比' },
  { id: 'cityTitle', label: '16 城房价走势' },
  { id: 'rankHeading', label: '16 城同比排名' },
  { id: 'volHeading', label: '西安二手住宅网签' },
  { id: 'lprHeading', label: '5 年期以上 LPR' },
  { id: 'landHeading', label: '西安住宅用地出让' },
  { id: 'archiveHeading', label: '小区成交价' },
  { id: 'dealHeading', label: '成交明细' },
];

const SOURCE_LINKS: Array<{ href: string; label: string }> = [
  { href: 'https://www.stats.gov.cn/sj/zxfb/index.html', label: '国家统计局 · 70 城历期数据' },
  { href: 'https://zjj.xa.gov.cn/zw/zfxxgkml/zwxx/gsgg/fcscjy/1.html', label: '西安住建局 · 房产市场交易月报' },
  { href: 'https://www.chinamoney.com.cn/chinese/bklpr/', label: '中国货币网 · LPR 报价' },
  { href: 'https://zygh.xa.gov.cn/ywpd/tdcrgg/zpgcrgg/1.html', label: '西安资源规划局 · 土地出让公告' },
  { href: 'http://sxggzyjy.xa.gov.cn/jydt/trading.html', label: '西安公共资源交易中心 · 土地成交结果' },
  { href: 'https://www.yicai.com/news/102638963.html', label: '第一财经 · 2025 年新一线城市名单' },
];

type AuthPhase = 'checking' | 'unauthenticated' | 'authenticated';

/** 西安楼市数据看板主容器：登录后只读拉取 5 张 Supabase 表并按 全国→城市→板块/土拍→小区 展示。 */
export function RealEstateDashboard() {
  const [authPhase, setAuthPhase] = useState<AuthPhase>('checking');
  const [user, setUser] = useState<User | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [dataset, setDataset] = useState<RealEstateDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const authEpochRef = useRef(0);
  const dataEpochRef = useRef(0);
  const activeUserId = user?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    const initialEpoch = ++authEpochRef.current;
    try {
      const client = createBrowserSupabaseClient();
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (cancelled || event === 'INITIAL_SESSION') return;
        authEpochRef.current += 1;
        if (event === 'SIGNED_OUT') {
          dataEpochRef.current += 1;
          setUser(null);
          setDataset(null);
          setErrorMsg(null);
          setLoading(false);
          setAuthPhase('unauthenticated');
        } else if (
          (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') &&
          session?.user
        ) {
          setUser((prev) => {
            if (prev && prev.id !== session.user.id) {
              dataEpochRef.current += 1;
              setDataset(null);
              setErrorMsg(null);
            }
            return session.user;
          });
          setAuthPhase('authenticated');
        }
      });
      void client.auth
        .getUser()
        .then(({ data: res, error }) => {
          if (cancelled || authEpochRef.current !== initialEpoch) return;
          if (!error && res.user) {
            setUser(res.user);
            setAuthPhase('authenticated');
          } else {
            dataEpochRef.current += 1;
            setUser(null);
            setDataset(null);
            setAuthPhase('unauthenticated');
          }
        })
        .catch(() => {
          if (cancelled || authEpochRef.current !== initialEpoch) return;
          dataEpochRef.current += 1;
          setUser(null);
          setDataset(null);
          setAuthPhase('unauthenticated');
        });
      return () => {
        cancelled = true;
        data.subscription.unsubscribe();
      };
    } catch {
      setAuthPhase('unauthenticated');
      return () => {
        cancelled = true;
      };
    }
  }, []);

  const loadData = useCallback(async () => {
    const reqEpoch = ++dataEpochRef.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const client = createBrowserSupabaseClient();
      const res = await fetchRealEstateDataset(client);
      if (dataEpochRef.current !== reqEpoch) return;
      setDataset(res);
    } catch (err) {
      if (dataEpochRef.current !== reqEpoch) return;
      setErrorMsg(err instanceof Error ? err.message : '数据加载失败，请稍后重试。');
    } finally {
      if (dataEpochRef.current === reqEpoch) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (authPhase === 'authenticated' && activeUserId) {
      void loadData();
    }
  }, [authPhase, activeUserId, loadData]);

  if (authPhase === 'checking') {
    return (
      <div className="flex min-h-[56vh] w-full items-center justify-center py-16">
        <Spin size="large" tip="正在核验登录状态…">
          <div className="h-24 w-64" aria-hidden />
        </Spin>
      </div>
    );
  }

  if (authPhase !== 'authenticated') {
    return (
      <div className="re-shell">
        <section className="re-surface">
          <Result
            status="info"
            title="登录后查看西安楼市"
            subTitle="本页汇总全国 70 城与 16 城指数、西安网签与 LPR、住宅用地出让及小区成交记录，需登录账号后查看。"
            extra={
              <Button type="primary" onClick={() => setLoginOpen(true)}>
                使用 GitHub 登录
              </Button>
            }
          />
          <LoginModal
            open={loginOpen}
            onClose={() => setLoginOpen(false)}
            redirectTo="/view/real-estate"
            title="登录以查看西安楼市"
            description="请使用 GitHub 账号登录后查看西安楼市行情与小区成交记录。"
          />
        </section>
      </div>
    );
  }

  if (loading && !dataset) {
    return (
      <div className="flex min-h-[56vh] w-full items-center justify-center py-16">
        <Spin size="large" tip="正在加载西安楼市数据…">
          <div className="h-24 w-64" aria-hidden />
        </Spin>
      </div>
    );
  }

  if (errorMsg && !dataset) {
    return (
      <div className="re-shell">
        <section className="re-surface">
          <Result
            status="warning"
            title="加载楼市数据失败"
            subTitle={errorMsg}
            extra={
              <Button type="primary" onClick={() => void loadData()}>
                重试
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  if (!dataset) return null;

  return (
    <div className="re-shell">
      <header className="re-header">
        <div>
          <h1 className="re-title">西安二手房行情与小区成交记录</h1>
          <p className="re-subtitle">
            按全国 → 城市 → 板块土拍 → 小区逐层展开，官方数据每周日定时同步。
          </p>
        </div>
        <nav className="re-shortcuts" aria-label="本页图表快捷入口">
          {SHORTCUT_ITEMS.map((item) => (
            <a key={item.id} href={`#${item.id}`} className="re-shortcut-btn">
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <NationalSection nbs70={dataset.nbs70} />
      <CitySection zjjMonthly={dataset.zjjMonthly} lprMonthly={dataset.lprMonthly} />
      <LandSection landDeals={dataset.landDeals} />
      <CommunitySection communityDeals={dataset.communityDeals} />

      <footer className="re-surface" id="sources">
        <h2 className="re-section-title">数据来源</h2>
        <nav className="re-sources-nav" aria-label="数据来源">
          {SOURCE_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="re-source-link"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </footer>
    </div>
  );
}
