import { DataLoadingState } from '@/components/research/data-loading-state';

/** 楼市观察路由加载态：与看板拉取态统一使用「数据正在加载中」。 */
export default function RealEstateLoading() {
  return <DataLoadingState />;
}
