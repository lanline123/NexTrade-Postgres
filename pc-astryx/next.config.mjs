/** @type {import('next').NextConfig} */
// pc-astryx：与 pc-semi 并行的 Astryx 版 PC 端。
// 部署并行子路径时构建期设 PC2_BASE_PATH=/pc2；本地/独立域名留空。
const basePath = process.env.PC2_BASE_PATH || '';
const apiBase = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');
const adminApiBase = (process.env.PC_ADMIN_API_BASE || apiBase.replace(':8181', ':8080')).replace(/\/$/, '');

const nextConfig = {
...(basePath? { basePath}: {}),
reactStrictMode: true,
poweredByHeader: false,
images: {
remotePatterns: [
{ protocol: 'https', hostname: '**'},
{ protocol: 'http', hostname: '**'},
],
},
async rewrites() {
return [
{ source: '/api/:path*', destination: `${apiBase}/api/:path*`},
{ source: '/adminapi/:path*', destination: `${adminApiBase}/adminapi/:path*`},
];
},
};

export default nextConfig;
