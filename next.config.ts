import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
const analytics = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN
  ? originOf(process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com")
  : "";

// The page is static, so there is no per-request nonce and Next's inline bootstrap needs
// 'unsafe-inline'. The policy still blocks other origins: no foreign script, no image beacon and
// no request to any host except this one and the configured analytics host.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${analytics ? ` ${analytics}` : ""}${dev ? " ws:" : ""}`,
  "frame-src 'none'",
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["unpdf"],
  // Only the PDF worker imports unpdf, from source text the tracer cannot follow.
  outputFileTracingIncludes: { "/api/optimize": ["./node_modules/unpdf/package.json", "./node_modules/unpdf/dist/*.mjs"] },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
