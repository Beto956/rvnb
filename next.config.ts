import type { NextConfig } from "next";

const isEmulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
const functionsOrigin = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  ? ` https://us-central1-${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.cloudfunctions.net`
  : "";
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];
const standardCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://maps.googleapis.com https://maps.gstatic.com https://apis.google.com https://www.gstatic.com https://accounts.google.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://maps.googleapis.com",
  "img-src 'self' data: blob: https://*.googleapis.com https://*.google.com https://*.gstatic.com https://*.googleusercontent.com https://*.firebaseapp.com https://*.firebasestorage.app https://*.firebasestorage.googleapis.com https://storage.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com https://*.firebaseapp.com https://*.web.app https://*.firebaseio.com wss://*.firebaseio.com${functionsOrigin}`,
  "frame-src 'self' https://*.firebaseapp.com https://*.web.app https://accounts.google.com https://*.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const headers = [
      ...securityHeaders,
      {
        key: "Content-Security-Policy",
        value: isEmulator
          ? [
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
            "frame-ancestors 'none'",
          ].join("; ")
          : standardCsp,
      },
    ];
    if (!isEmulator && process.env.NODE_ENV === "production") {
      headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
    }
    return [{
      source: "/:path*",
      headers,
    }];
  },
};

export default nextConfig;
