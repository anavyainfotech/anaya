import { createClient } from "@aws-amplifygen3/backend-client-js";

let backend;

function localBackendFetch(url) {
  const target = new URL(url);
  return async (input, init) => {
    const request = new Request(input, init);
    const remote = new URL(request.url);
    if (remote.origin !== target.origin) return fetch(request);
    const localUrl = "/api/dev-backend" + remote.pathname + remote.search;
    return fetch(localUrl, {
      method: request.method,
      headers: request.headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
      signal: request.signal,
      redirect: request.redirect,
      credentials: "same-origin",
    });
  };
}

export function getBackend() {
  if (!backend) {
    const url = process.env.AMPLIFY_BACKEND_URL;
    const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Amplify backend is not configured");
    const local = process.env.NODE_ENV === "development" && typeof window !== "undefined" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
    backend = createClient(url, key, {
      auth: { sessionStore: "cookie", ...(local ? { authMode: "token" } : {}) },
      ...(local ? { global: { fetch: localBackendFetch(url) } } : {}),
    });
  }
  return backend;
}
