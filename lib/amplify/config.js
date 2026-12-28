import { createClient } from "@aws-amplifygen3/backend-client-js";

let backend;
export function getBackend() {
  if (!backend) {
    const url = process.env.AMPLIFY_BACKEND_URL;
    const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Amplify backend is not configured");
    backend = createClient(url, key, { auth: { sessionStore: "cookie" } });
  }
  return backend;
}
