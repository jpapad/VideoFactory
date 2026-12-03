import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Το κουμπί του Next κάτω αριστερά καλύπτει στοιχεία του Studio· τα σφάλματα εμφανίζονται κανονικά.
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Φορτώνουν native binaries και webpack, άρα δεν πρέπει να περάσουν από το bundle του Next.
  serverExternalPackages: ["@remotion/bundler", "@remotion/renderer"],
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: "/:folder(audio|assets|exports|music)/:file",
          destination: "/api/media/:folder/:file",
        },
        // Τα built-in SFX: αν κάποιο λείπει από το public/sfx/, ξαναφτιάχνεται εκεί.
        { source: "/sfx/:file", destination: "/api/sfx/:file" },
      ],
    };
  },
};

export default nextConfig;
