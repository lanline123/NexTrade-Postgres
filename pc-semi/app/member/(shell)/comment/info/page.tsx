import type { Metadata } from 'next';
import CommentInfoClient from '@/components/CommentInfoClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '评价晒单 · 万物新生', robots: { index: false, follow: false } };

export default function CommentInfoPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const raw = searchParams?.orderId || searchParams?.id;
  const orderId = Number(Array.isArray(raw) ? raw[0] : raw) || 0;
  return (
    <>
      {/* 旧版 Info.vue：CommonPageContainer > .menu(MemberNav) + .info-row > .collection */}
      <div className="mp-comment-info">
        <div className="info-row">
          <CommentInfoClient orderId={orderId} />
        </div>
      </div>
    </>
  );
}
