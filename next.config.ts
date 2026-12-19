import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow dev assets from the Mac's current Wi-Fi address during phone testing.
  allowedDevOrigins: ['127.0.0.1', ...(process.env.DEV_WIFI_IP ? [process.env.DEV_WIFI_IP] : [])],
};

export default nextConfig;
