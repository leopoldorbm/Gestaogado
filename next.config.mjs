/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    ...(process.env.SUPABASE_URL ? { SUPABASE_URL: process.env.SUPABASE_URL } : {}),
    ...(process.env.SUPABASE_PUBLISHABLE_KEY
      ? { SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY }
      : {}),
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  images: {
    unoptimized: true,
  },
  transpilePackages: ['geist', 'lucide-react'],
}

export default nextConfig
