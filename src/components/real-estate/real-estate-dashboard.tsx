'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Result } from 'antd';

import { DataLoadingState } from '@/components/research/data-loading-state';
import type { User } from '@supabase/supabase-js';

import { LoginModal } from '@/components/auth/login-modal';
import { describeError } from '@/lib/describe-error';
import type { CommunityDealRow, CommunityRentalRow } from '@/lib/real-estate/types';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import {
  fetchCommunityDeals,
  fetchCommunityRentals,
  fetchPublicRealEstateDataset,
  type PublicRealEstateDataset,
} from '@/lib/supabase/real-estate-repository';

import { CitySection } from './city-section';
import { CommunitySection } from './community-section';
import { LandSection } from './land-section';
import { FISCAL_DATA_SOURCE } from '@/lib/real-estate/national-fiscal-data';
import {
  NATIONAL_FISCAL_SANKEY_ANCHOR,
  NATIONAL_FISCAL_SANKEY_TITLE,
} from './national-fiscal-sankey-chart';
import { NationalSection } from './national-section';
import './real-estate.css';

const SHORTCUT_ITEMS: Array<{ id: string; label: string }> = [
  { id: NATIONAL_FISCAL_SANKEY_ANCHOR, label: NATIONAL_FISCAL_SANKEY_TITLE },
  { id: 'devInvestHeading', label: '房地产开发投资' },
  { id: 'leverageHeading', label: '居民杠杆率对比' },
  { id: 'dsrHeading', label: '中美私人偿债率' },
  { id: 'hhLoanHeading', label: '居民新增贷款' },
  { id: 'compareHeading', label: '西安与 70 城同比' },
  { id: 'cityTitle', label: '70 城房价走势' },
  { id: 'volHeading', label: '西安二手住宅网签' },
  { id: 'lprHeading', label: '5 年期以上 LPR' },
  { id: 'landHeading', label: '西安住宅用地出让' },
  { id: 'quarterlyHeading', label: '季度结构拆解' },
  { id: 'archiveHeading', label: '小区成交价' },
  { id: 'dealHeading', label: '成交明细' },
  { id: 'rentalHeading', label: '租赁与租售比' },
];

const SOURCE_LINKS: Array<{ href: string; label: string }> = [
  { href: FISCAL_DATA_SOURCE, label: '财政部 · 财政收支统计' },
  { href: 'https://www.stats.gov.cn/sj/zxfb/index.html', label: '国家统计局 · 70 城房价与开发投资' },
  { href: 'https://data.bis.org/', label: '国际清算银行（BIS） · 居民杠杆率与 DSR' },
  { href: 'https://www.pbc.gov.cn/diaochatongjisi/116219/116319/index.html', label: '中国人民银行 · 住户人民币贷款' },
  { href: 'https://zjj.xa.gov.cn/zw/zfxxgkml/zwxx/gsgg/fcscjy/1.html', label: '西安住建局 · 房产市场交易月报' },
  { href: 'https://www.chinamoney.com.cn/chinese/bklpr/', label: '中国货币网 · LPR 报价' },
  { href: 'https://zygh.xa.gov.cn/ywpd/tdcrgg/zpgcrgg/1.html', label: '西安资源规划局 · 土地出让公告' },
  { href: 'https://sxggzyjy.xa.gov.cn/jydt/trading.html', label: '西安公共资源交易中心 · 土地成交结果' },
];

type AuthPhase = 'checking' | 'unauthenticated' | 'authenticated';

/** 西安楼市数据看板：官方全国/城市/土拍数据公开可读，仅「小区成交价」加蒙层要求登录后查看。 */
export function RealEstateDashboard() {
  const [authPhase, setAuthPhase] = useState<AuthPhase>('checking');
  const [user, setUser] = useState<User | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  const [publicData, setPublicData] = useState<PublicRealEstateDataset | null>(null);
  const [publicLoading, setPublicLoading] = useState(true);
  const [publicError, setPublicError] = useState<string | null>(null);

  const [communityDeals, setCommunityDeals] = useState<CommunityDealRow[]>([]);
  const [communityRentals, setCommunityRentals] = useState<CommunityRentalRow[]>([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState<string | null>(null);
  const [rentalError, setRentalError] = useState<string | null>(null);

  const authEpochRef = useRef(0);
  const communityEpochRef = useRef(0);
  const activeUserId = user?.id ?? null;

  const loadPublicData = useCallback(async () => {
    setPublicLoading(true);
    setPublicError(null);
    try {
      const client = createBrowserSupabaseClient();
      const res = await fetchPublicRealEstateDataset(client);
      setPublicData(res);
    } catch (err) {
      setPublicError(describeError(err, '楼市数据加载失败，请稍后重试'));
    } finally {
      setPublicLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    let cancelled = false;
    const initialEpoch = ++authEpochRef.current;
    try {
      const client = createBrowserSupabaseClient();
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (cancelled || event === 'INITIAL_SESSION') return;
        authEpochRef.current += 1;
        if (event === 'SIGNED_OUT') {
          communityEpochRef.current += 1;
          setUser(null);
          setCommunityDeals([]);
          setCommunityRentals([]);
          setCommunityError(null);
          setRentalError(null);
          setCommunityLoading(false);
          setAuthPhase('unauthenticated');
        } else if (
          (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') &&
          session?.user
        ) {
          setUser(prev => {
            if (prev && prev.id !== session.user.id) {
              communityEpochRef.current += 1;
              setCommunityDeals([]);
              setCommunityRentals([]);
              setCommunityError(null);
              setRentalError(null);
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
            communityEpochRef.current += 1;
            setUser(null);
            setCommunityDeals([]);
            setCommunityRentals([]);
            setAuthPhase('unauthenticated');
          }
        })
        .catch(() => {
          if (cancelled || authEpochRef.current !== initialEpoch) return;
          communityEpochRef.current += 1;
          setUser(null);
          setCommunityDeals([]);
          setCommunityRentals([]);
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

  const loadCommunityData = useCallback(async () => {
    const reqEpoch = ++communityEpochRef.current;
    setCommunityLoading(true);
    setCommunityError(null);
    setRentalError(null);
    try {
      const client = createBrowserSupabaseClient();
      const [dealsRes, rentalsRes] = await Promise.allSettled([
        fetchCommunityDeals(client),
        fetchCommunityRentals(client),
      ]);
      if (communityEpochRef.current !== reqEpoch) return;
      if (dealsRes.status === 'fulfilled') {
        setCommunityDeals(dealsRes.value);
      } else {
        setCommunityError(describeError(dealsRes.reason, '小区成交记录加载失败，请稍后重试'));
      }
      if (rentalsRes.status === 'fulfilled') {
        setCommunityRentals(rentalsRes.value);
      } else {
        setRentalError(describeError(rentalsRes.reason, '小区租赁记录加载失败，请稍后重试'));
      }
    } catch (err) {
      if (communityEpochRef.current !== reqEpoch) return;
      setCommunityError(describeError(err, '小区成交记录加载失败，请稍后重试'));
    } finally {
      if (communityEpochRef.current === reqEpoch) {
        setCommunityLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (authPhase === 'authenticated' && activeUserId) {
      void loadCommunityData();
    }
  }, [authPhase, activeUserId, loadCommunityData]);

  if (publicLoading && !publicData) {
    return <DataLoadingState />;
  }

  if (publicError && !publicData) {
    return (
      <div className="re-shell">
        <section className="re-surface">
          <Result
            status="warning"
            title="加载楼市数据失败"
            subTitle={publicError}
            extra={
              <Button type="primary" onClick={() => void loadPublicData()}>
                重试
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  if (!publicData) return null;

  const hasQuarterlyCard =
    authPhase === 'authenticated' && communityDeals.length > 0;
  const hasRentalCard =
    authPhase === 'authenticated' && communityRentals.length > 0;
  const visibleShortcuts = SHORTCUT_ITEMS.filter(item => {
    if (item.id === 'quarterlyHeading') return hasQuarterlyCard;
    if (item.id === 'rentalHeading') return hasRentalCard;
    return true;
  });

  return (
    <div className="re-shell">
      <header className="re-header">
        <div>
          <h1 className="re-title">楼市观察</h1>
          <p className="re-subtitle">
            按「全国宏观 → 70 城走势 → 西安网签与土拍 → 小区成交与租赁」逐层展开，看清楼市冷暖。
          </p>
        </div>
        <nav className="re-shortcuts" aria-label="本页图表快捷入口">
          {visibleShortcuts.map(item => (
            <a key={item.id} href={`#${item.id}`} className="re-shortcut-btn">
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <NationalSection nbs70={publicData.nbs70} />
      <CitySection zjjMonthly={publicData.zjjMonthly} lprMonthly={publicData.lprMonthly} />
      <LandSection landDeals={publicData.landDeals} />
      <CommunitySection
        communityDeals={communityDeals}
        communityRentals={communityRentals}
        isAuthenticated={authPhase === 'authenticated'}
        authChecking={authPhase === 'checking'}
        loading={communityLoading}
        errorMsg={communityError}
        rentalErrorMsg={rentalError}
        onRequestLogin={() => setLoginOpen(true)}
        onRetry={() => void loadCommunityData()}
        onRetryRentals={() => void loadCommunityData()}
      />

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

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        redirectTo="/view/real-estate"
        title="登录后查看小区成交价"
        description="全国、西安网签与土拍数据无需登录即可查看；小区成交记录仅对已登录账号开放。"
      />
    </div>
  );
}
