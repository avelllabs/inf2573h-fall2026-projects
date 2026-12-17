import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bloom",
    short_name: "Bloom",
    description: "Grow one idea at a time.",
    start_url: "/today",
    display: "standalone",
    background_color: "#F5EFE4",
    theme_color: "#1E2A5A",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
