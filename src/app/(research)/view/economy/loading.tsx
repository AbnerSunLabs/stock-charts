import { DataLoadingState } from '@/components/research/data-loading-state';

/** 经济观察路由加载态：与楼市观察统一使用「数据正在加载中」。 */
export default function EconomyLoading() {
  return <DataLoadingState />;
}
