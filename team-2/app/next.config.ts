import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the Next.js badge so it doesn't cover Bloom's bottom bar during testing
  devIndicators: false,
};

export default nextConfig;
