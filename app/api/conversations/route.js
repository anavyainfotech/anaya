import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { resolveWidget } from "@/lib/widget-access";

const cors = { "Access-Control-Allow-Origin": "*" };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const record = await resolveWidget(request, params.get("domain"), params.get("domain_id"));
    const session = params.get("session_id");
    if (!record || !session || session.length > 160) return NextResponse.json({ error: "Unavailable" }, { status: 403, headers: cors });
    const { rows } = await query("SELECT messages, handling_mode FROM conversations WHERE domain_id = $1 AND session_id = $2 AND updated_at > NOW() - INTERVAL '7 days' LIMIT 1", [record.id, session]);
    return NextResponse.json({ messages: rows[0]?.messages || [], handlingMode: rows[0]?.handling_mode || "ai" }, { headers: cors });
  } catch (error) {
    console.error("Conversation read failed", error);
    return NextResponse.json({ error: "Conversation unavailable" }, { status: 503, headers: cors });
  }
}

export async function PATCH(request) {
  try {
    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (!body || !uuid.test(body.id || "")) return NextResponse.json({ error: "Invalid conversation" }, { status: 400 });
    const { id, status, handlingMode, unread, text } = body;
    if ((status != null && !["active", "resolved"].includes(status)) || (handlingMode != null && !["ai", "human"].includes(handlingMode)) || (unread != null && typeof unread !== "boolean") || (text != null && (typeof text !== "string" || !text.trim() || text.length > 4000))) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
    const message = text ? { id: crypto.randomUUID(), sender: "human", time: new Date().toISOString(), text: text.trim() } : null;
    const { rows } = await query(`UPDATE conversations c SET status = COALESCE($3, c.status), handling_mode = COALESCE($4, c.handling_mode), unread = COALESCE($5, c.unread), messages = COALESCE(c.messages, '[]'::jsonb) || $6::jsonb, last_message = COALESCE($7, c.last_message), updated_at = CASE WHEN $7::text IS NULL THEN c.updated_at ELSE NOW() END FROM domains d WHERE c.domain_id = d.id AND c.id = $1 AND d.user_id = $2 AND c.updated_at > NOW() - INTERVAL '7 days' RETURNING c.id`, [id, user.id, status ?? null, message ? "human" : handlingMode ?? null, unread ?? null, JSON.stringify(message ? [message] : []), message?.text || null]);
    if (!rows.length) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Conversation update failed", error);
    return NextResponse.json({ error: "Could not update conversation" }, { status: 500 });
  }
}
