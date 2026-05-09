// next.config.mjs
/** @type {import('next').NextConfig} */
const nextConfig = {
  // Mapbox GL requires this
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      'mapbox-gl': 'mapbox-gl',
    };
    return config;
  },
};

export default nextConfig;
