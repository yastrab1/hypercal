import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";
import { basePath } from "./base";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`${basePath}sw.js`, {
        scope: basePath,
        updateViaCache: "none",
      })
      .then((registration) => {
        registration.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible")
            registration.update().catch(() => {});
        });
      })
      .catch(() => {});
    // Under a prefix, retire the root-scoped worker an earlier root deployment
    // registered at /sw.js; it would otherwise answer prefixed navigations
    // that redirect (e.g. /hypercal) with its stale root offline shell.
    if (basePath !== "/")
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          registrations
            .filter(
              (r) =>
                r.scope === `${location.origin}/` &&
                (r.active || r.waiting || r.installing)?.scriptURL ===
                  `${location.origin}/sw.js`,
            )
            .forEach((r) => r.unregister().catch(() => {})),
        )
        .catch(() => {});
  });
}
