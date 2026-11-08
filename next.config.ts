import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false, devIndicators: false,
  // Verification and reset tokens occur in URLs. Keep them out of development request logs.
  logging: { incomingRequests: false, serverFunctions: false, browserToTerminal: false },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() { return [{ source: "/:path*", headers: [
    { key:"Referrer-Policy",value:"no-referrer" },
    { key:"X-Content-Type-Options",value:"nosniff" },
    { key:"X-Frame-Options",value:"DENY" },
    { key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=()" },
  ] }]; },
};
export default config;
