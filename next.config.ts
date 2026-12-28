import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages that grant or revoke access to the account must not be framed.
  async headers() {
    return ["/oauth/:path*", "/account/assistants"].map((source) => ({
      source,
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    }));
  },
};

export default nextConfig;
