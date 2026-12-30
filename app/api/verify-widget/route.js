import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { normalizeDomain } from "@/lib/widget-access";
import { fetchPublicHtml } from "@/lib/public-html";

export async function POST(request) {
  try {
    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { domain } = await request.json();
    const host = normalizeDomain(domain);
    if (!host) return NextResponse.json({ error: "Invalid domain" }, { status: 400 });
    const { rows } = await query("SELECT id FROM domains WHERE lower(domain_name) = $1 AND user_id = $2", [host, user.id]);
    if (rows.length !== 1) return NextResponse.json({ error: "Website not found" }, { status: 404 });
    const html = await fetchPublicHtml("https://" + host);
    const scripts = html.match(/<script\b[^>]*>/gi) || [];
    const connected = scripts.some(tag => /\bsrc\s*=\s*["'][^"']*\/widget\.js(?:\?[^"']*)?["']/i.test(tag) && (tag.includes(rows[0].id) || tag.includes(host)));
    if (connected) await query("UPDATE domains SET status = 'connected' WHERE id = $1 AND user_id = $2", [rows[0].id, user.id]);
    return NextResponse.json({ connected, domain: host, message: connected ? "Widget detected successfully." : "Widget script not found on website." });
  } catch (error) {
    console.error("Widget verification failed", error);
    return NextResponse.json({ connected: false, message: "Could not verify website." }, { status: 502 });
  }
}
