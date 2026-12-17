import { join } from "node:path";
import type { NextConfig } from "next";

const isHttps = process.env.PUBLIC_URL?.startsWith("https://") ?? false;

// Constrói um remotePattern a partir de uma URL base, com fallback.
// Usado para liberar o host do imgproxy e do gateway S3 do SeaweedFS no Next Image.
function patternFromEnv(envKey: string, fallback: string, pathname: string) {
  let base: URL;
  try {
    base = new URL(process.env[envKey] || fallback);
  } catch {
    base = new URL(fallback);
  }
  const port = base.port ? Number(base.port) : undefined;
  return {
    protocol: base.protocol.replace(":", "") as "http" | "https",
    hostname: base.hostname,
    ...(port ? { port: String(port) } : {}),
    pathname,
  };
}

const imgproxyPattern = patternFromEnv(
  "NEXT_PUBLIC_IMGPROXY_URL",
  "http://localhost:8081",
  "/**",
);
const s3Pattern = patternFromEnv(
  "NEXT_PUBLIC_S3_PUBLIC_BASE_URL",
  process.env.S3_PUBLIC_BASE_URL || "http://localhost:9000",
  "/mangashelf/**",
);
const apiPattern = patternFromEnv(
  "NEXT_PUBLIC_API_URL",
  "http://localhost:8082",
  "/api/**",
);

// Origens de imagem permitidas no CSP (img-src): self + imgproxy + gateway S3.
const imgSrcOrigins = ["'self'", "data:", "blob:"]
  .concat([imgproxyPattern, s3Pattern, apiPattern].map((p) => `${p.protocol}://${p.hostname}${p.port ? `:${p.port}` : ""}`))
  .join(" ");

const nextConfig: NextConfig = {
  outputFileTracingRoot: join(import.meta.dirname),
  images: {
    remotePatterns: [
      // imgproxy (capas e páginas passam por aqui quando configurado)
      imgproxyPattern,
      // API backend (proxy de imagens quando não há imgproxy/S3 público)
      apiPattern,
      // Gateway S3 do SeaweedFS (serviço direto de imagens finais, modo static/CDN)
      s3Pattern,
    ],
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:8082/:path*",
      },
      {
        source: "/covers",
        destination: "http://localhost:8082/api/covers",
      },
      {
        source: "/rss/:path*",
        destination: "http://localhost:8082/rss/:path*",
      },
      {
        source: "/setup",
        destination: "http://localhost:8082/setup",
      },
      {
        source: "/setup/status",
        destination: "http://localhost:8082/setup/status",
      },
    ];
  },
  async headers() {
    const headers = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "no-referrer",
      },
      {
        key: "Permissions-Policy",
        value: "geolocation=(), microphone=(), camera=()",
      },
      {
        key: "Cross-Origin-Opener-Policy",
        value: "same-origin",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
          "style-src 'self' 'unsafe-inline'",
          `img-src ${imgSrcOrigins}`,
          "connect-src 'self' http://localhost:8082 http://localhost:9000 http://localhost",
          "font-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          "frame-ancestors 'none'",
        ].join("; "),
      },
    ];
    if (isHttps) {
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }
    return [
      {
        source: "/:path*",
        headers,
      },
    ];
  },
};

export default nextConfig;
