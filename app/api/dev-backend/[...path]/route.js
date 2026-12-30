import { NextResponse } from "next/server";

async function relay(request, { params }) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  const incoming = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(incoming.hostname) ||
      (origin && origin !== incoming.origin) ||
      request.headers.get("sec-fetch-site") === "cross-site") {
    return new NextResponse(null, { status: 403 });
  }
  const { path } = await params;
  if (!["auth", "rest"].includes(path[0]) || path.some(part => part === "." || part === ".." || part.includes("/"))) {
    return new NextResponse(null, { status: 404 });
  }
  const backend = process.env.AMPLIFY_BACKEND_URL;
  if (!backend) return NextResponse.json({ error: "Backend is not configured" }, { status: 503 });
  const target = new URL(path.map(encodeURIComponent).join("/"), backend.replace(/\/$/, "") + "/");
  target.search = incoming.search;
  const headers = new Headers({ origin: "https://anaya.amplify.app" });
  for (const name of ["content-type", "accept", "apikey", "authorization", "x-amplifygen3-session", "x-amplifygen3-client", "prefer", "range", "range-unit", "accept-profile", "content-profile"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-range", "x-amplifygen3-set-session", "location", "preference-applied", "range-unit"]) {
      const value = response.headers.get(name);
      if (value !== null) responseHeaders.set(name, value);
    }
    return new NextResponse(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return NextResponse.json({ error: "Cloud backend unavailable" }, { status: 502 });
  }
}

export const GET = relay;
export const HEAD = relay;
export const POST = relay;
export const PATCH = relay;
export const PUT = relay;
export const DELETE = relay;
