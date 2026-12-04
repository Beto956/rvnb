import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS !== "true") return [];
    return [{
      source: "/:path*",
      headers: [{
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: http://127.0.0.1:9199",
          "font-src 'self' data:",
          "connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*",
          "frame-src 'self' http://127.0.0.1:9099",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; "),
      }],
    }];
  },
};

export default nextConfig;
