import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "eventpass",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-21",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: "dbd33262-e7b2-4e99-ae87-df4e9381cd24", name: "eventpass-db" }),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      // "1" only in .dev.vars for local testing; the dev login also refuses non-localhost hosts.
      DEV_LOGIN: bindings.secret(),
    },
  }),
});
