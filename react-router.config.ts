import type { Config } from "@react-router/dev/config";

export default {
  // Pages are rendered on the server first.
  ssr: true,
  // Version 8's behaviour, switched on ahead of time, so a later move from 7 to 8 is small.
  future: {
    v8_middleware: true,
    v8_splitRouteModules: true,
    v8_viteEnvironmentApi: true,
    v8_passThroughRequests: true,
    v8_trailingSlashAwareDataRequests: true,
  },
} satisfies Config;
