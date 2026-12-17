import type { Metadata } from 'next';
import ChatClient from '@/components/longtail/ChatClient';
import { Tabs } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '客服消息', description: '与平台或店铺客服在线沟通。' };

// 客服入口 /chat?shopId=&productId=&orderId=（需登录）。
export default function ChatPage() {
  return (
    <section className="pc2-section">
      <h2>客服消息</h2>
      <Tabs items={[
        { label: '在线客服', href: '/chat', on: true },
        { label: '帮助中心', href: '/help' },
      ]} />
      <ChatClient />
    </section>
  );
}
