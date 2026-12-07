/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    staleTimes: { dynamic: 0 },
  },
  images: {
    remotePatterns: [{ hostname: "*.supabase.co" }, { hostname: "images.unsplash.com" }],
  },

  // pdfjs-dist (used by react-pdf) has an optional Node "canvas" dependency
  // that must not be bundled for the browser build.
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },

  async redirects() {
    // The module was renamed Ararka -> Gnahatum. Keep old links working.
    return [
      { source: "/ararka", destination: "/gnahatum", permanent: true },
      { source: "/ararka/:path*", destination: "/gnahatum/:path*", permanent: true },
    ];
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.youtube.com https://challenges.cloudflare.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: *.supabase.co https://images.unsplash.com",
              "media-src 'self' blob: *.supabase.co https://drive.google.com",
              "font-src 'self'",
              "frame-src 'self' https://www.youtube.com https://player.vimeo.com https://drive.google.com https://docs.google.com https://www.canva.com https://challenges.cloudflare.com https://*.supabase.co",
              "connect-src 'self' *.supabase.co wss://*.supabase.co https://api.openai.com https://generativelanguage.googleapis.com https://api.anthropic.com https://challenges.cloudflare.com",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
