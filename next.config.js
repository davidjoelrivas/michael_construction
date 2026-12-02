/** @type {import('next').NextConfig} */

// Política de seguridad de contenido (CSP). Lista cerrada de lo que el sitio
// realmente usa — si se agrega un servicio externo nuevo (analítica, otro
// mapa, un chat…), hay que añadirlo aquí o el navegador lo bloqueará:
//   - Google Fonts (hoja de estilos + archivos de fuente)
//   - Google Maps (iframe del área de servicio)
//   - Supabase Storage (fotos del portafolio subidas desde el panel)
// 'unsafe-inline' en script/style es necesario para el arranque de Next.js
// (scripts inline) y styled-jsx; no hay eval en producción.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.supabase.co",
  "frame-src https://www.google.com https://maps.google.com",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  // Nadie puede incrustar el sitio en un iframe (evita clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  async headers() {
    return [
      // CSP estricta solo en producción: `next dev` necesita eval para el
      // recargado en caliente y se rompería.
      {
        source: "/:path*",
        headers: process.env.NODE_ENV === "production"
          ? securityHeaders
          : securityHeaders.filter((h) => h.key !== "Content-Security-Policy"),
      },
      // El panel y la API nunca deben aparecer en buscadores ni guardarse en
      // cachés intermedias (robots.txt solo "pide" no indexar).
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/servicios", destination: "/services", permanent: true },
      { source: "/portafolio", destination: "/portfolio", permanent: true },
      { source: "/resenas", destination: "/reviews", permanent: true },
      { source: "/contacto", destination: "/contact", permanent: true },
      { source: "/estimado", destination: "/contact", permanent: true },
      { source: "/estimate", destination: "/contact", permanent: true },
    ];
  },
};

module.exports = nextConfig;
