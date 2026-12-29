import type { Config } from "@react-router/dev/config";

export default {
  // Pages are rendered on the server first.
  ssr: true,
  // The framework refuses a grant or a spend whose page address ("Origin")
  // differs from the address the server sees. Behind the host's proxy the page
  // is https and the server sees http, so the hosted demo's own name is
  // listed here. On your own machine the two match and nothing is needed.
  allowedActionOrigins: ["token-credits-demo.fly.dev"],
  // Version 8's behaviour, switched on ahead of time, so a later move from 7 to 8 is small.
  future: {
    v8_middleware: true,
    v8_splitRouteModules: true,
    v8_viteEnvironmentApi: true,
    v8_passThroughRequests: true,
    v8_trailingSlashAwareDataRequests: true,
  },
} satisfies Config;
