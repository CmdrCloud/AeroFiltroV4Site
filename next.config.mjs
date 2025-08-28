/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { unoptimized: true } // we draw on <canvas>, not <Image>
};
export default nextConfig;
