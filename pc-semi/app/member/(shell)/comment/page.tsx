import type { Metadata } from 'next';
import CommentCenterClient from '@/components/CommentCenterClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '评价晒单 · 万物新生', robots: { index: false, follow: false } };

export default function CommentCenterPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  // 旧版 List.vue：orderType query 初始化 Tab（0 待评价 / 1 待晒单 / 2 已评价）
  const rawType = searchParams?.orderType;
  const orderType = Number(Array.isArray(rawType) ? rawType[0] : rawType);
  const initialTab = orderType === 1 ? 'showed' : orderType === 2 ? 'commented' : orderType === 0 ? 'pending' : undefined;
  return (
    <>
      {/* 旧版 List.vue：CommonPageContainer > .menu(MemberNav) + .info-row.collection-store */}
      <div className="mp-comment-list">
        <div className="info-row collection-store">
          <CommentCenterClient initialTab={initialTab} />
        </div>
      </div>
    </>
  );
}
