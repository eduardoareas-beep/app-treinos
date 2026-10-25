/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        // Fotos da biblioteca de exercícios: mudam raramente. 30 dias no aparelho e,
        // depois disso, a cópia velha é usada enquanto a nova chega.
        source: "/exercises/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
