import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its font metrics from its own folder at run time: kept out of the bundle (the itinerary PDF).
  serverExternalPackages: ["pdfkit"],
};

export default nextConfig;
