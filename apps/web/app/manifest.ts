import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ShifoAI",
    short_name: "ShifoAI",
    description: "Klinikalar uchun AI administrator va yengil CRM",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#16447F",
    lang: "uz",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
