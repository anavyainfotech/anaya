import { NextResponse } from "next/server";
import { getPool, query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { generateEmbedding } from "@/lib/gemini";
import { crawlWebsite } from "@/lib/crawler";

// GET: Fetch all crawled and manually added knowledge items
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const domain = searchParams.get("domain");

    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const clean = domain?.replace(/^https?:\/\//i, "").replace(/\/$/, "") || null;
    const { rows: pages } = await query(
      `SELECT p.id, p.domain_id, p.url, p.title, p.markdown_content, p.char_count, p.created_at, (p.embedding IS NOT NULL) AS indexed
       FROM crawled_pages p JOIN domains d ON d.id = p.domain_id
       WHERE d.user_id = $1 AND ($2::text IS NULL OR d.domain_name = $2)
       ORDER BY p.created_at DESC`, [user.id, clean]
    );
    return NextResponse.json({ success: true, pages: pages || [] });
  } catch (err) {
    console.error("Knowledge GET API error:", err);
    return NextResponse.json({ error: "Knowledge operation failed" }, { status: 500 });
  }
}

// POST: Add new knowledge entity (Website crawl, File, FAQs, or raw Text)
export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const { type, domain, url, title, content, faqs, filename, max_pages } = body;

    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (!["website", "file", "faqs", "text"].includes(type) || typeof domain !== "string" || !domain.trim() || [title, content, filename].some(value => value != null && typeof value !== "string")) return NextResponse.json({ error: "Invalid knowledge entity" }, { status: 400 });
    if (["file", "text"].includes(type) && !content?.trim()) return NextResponse.json({ error: "Content is required" }, { status: 400 });
    if (type === "faqs" && (!Array.isArray(faqs) || !faqs.length || faqs.some(f => typeof f?.question !== "string" || typeof f?.answer !== "string" || !f.question.trim() || !f.answer.trim()))) return NextResponse.json({ error: "Questions and answers are required" }, { status: 400 });
    // Locate existing domain record
    let cleanDomain = (domain || "custom-knowledge").replace(/^https?:\/\//i, "").replace(/\/$/, "");
    // Crawl before creating records so failed fetches cannot create indexed placeholders.
    let crawlResult = null;
    if (type === "website") {
      if (typeof url !== "string" || !url.trim()) return NextResponse.json({ error: "Website URL is required" }, { status: 400 });
      crawlResult = await crawlWebsite(url, Math.min(10, Math.max(1, Number(max_pages) || 5)));
    }

    let domainRecord = null;
    if (user?.id) {
      const { rows } = await query(
        "SELECT * FROM domains WHERE domain_name = $1 AND user_id = $2 LIMIT 1",
        [cleanDomain, user.id]
      );
      domainRecord = rows[0] || null;
    }

    if (!domainRecord) return NextResponse.json({ error: "Website not found" }, { status: 404 });

    // 2. Handle specific entity types
    let itemsToInsert = [];

    if (type === "website") {
      itemsToInsert = crawlResult.pages.map((p) => ({
        url: p.url,
        title: p.title || p.url,
        markdown_content: p.markdown,
        char_count: p.char_count,
      }));
    } else if (type === "file") {
      const maxCharLimit = 50000; // ~10,000 words safety limit for AI embeddings
      const sanitizedContent = (content || "").slice(0, maxCharLimit);

      itemsToInsert = [{
        url: `file://${filename || "document.txt"}`,
        title: title || filename || "Uploaded Document",
        markdown_content: sanitizedContent,
        char_count: sanitizedContent.length,
      }];
    } else if (type === "faqs") {
      const formattedFaqContent = Array.isArray(faqs)
        ? faqs.map((f) => `### Q: ${f.question}\nA: ${f.answer}`).join("\n\n")
        : content || "";

      itemsToInsert = [{
        url: `https://${cleanDomain}/faqs#${Date.now()}`,
        title: title || "Frequently Asked Questions",
        markdown_content: formattedFaqContent,
        char_count: formattedFaqContent.length,
      }];
    } else if (type === "text") {
      itemsToInsert = [{
        url: `https://${cleanDomain}/note#${Date.now()}`,
        title: title || "Custom Knowledge Note",
        markdown_content: content || "",
        char_count: (content || "").length,
      }];
    } else {
      return NextResponse.json({ error: "Invalid knowledge entity type" }, { status: 400 });
    }

    // 3. Generate Vector Embeddings and Insert into Supabase
    const embedded = await Promise.all(itemsToInsert.map(async item => {
      const vector = await generateEmbedding(`Title: ${item.title}\nURL: ${item.url}\nContent: ${item.markdown_content}`);
      return { ...item, vector: vector ? `[${vector.join(",")}]` : null };
    }));
    const db = await (await getPool()).connect();
    const insertedRecords = [];
    try {
      await db.query("BEGIN");
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${user.id}:${cleanDomain}`]);
      for (const item of embedded) {
        const params = [domainRecord.id, item.url, item.title, item.markdown_content, item.char_count, item.vector];
        let result = await db.query(`UPDATE crawled_pages SET title = $3, markdown_content = $4, char_count = $5, embedding = CASE WHEN $6::vector IS NULL AND markdown_content IS NOT DISTINCT FROM $4 AND title IS NOT DISTINCT FROM $3 THEN embedding ELSE $6::vector END WHERE domain_id = $1 AND url = $2 RETURNING id, domain_id, url, title, markdown_content, char_count, created_at, (embedding IS NOT NULL) AS indexed`, params);
        if (!result.rowCount) result = await db.query(`INSERT INTO crawled_pages (domain_id, url, title, markdown_content, char_count, embedding) VALUES ($1, $2, $3, $4, $5, $6::vector) RETURNING id, domain_id, url, title, markdown_content, char_count, created_at, (embedding IS NOT NULL) AS indexed`, params);
        insertedRecords.push({...result.rows[0], search_mode: result.rows[0].indexed ? "vector" : "keyword"});
      }
      await db.query("UPDATE domains SET pages_count = (SELECT count(*) FROM crawled_pages WHERE domain_id = $1) WHERE id = $1", [domainRecord.id]);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }

    return NextResponse.json({
      success: true,
      count: insertedRecords.length,
      records: insertedRecords,
    });
  } catch (error) {
    console.error("Knowledge POST API Error:", error);
    return NextResponse.json({ error: "Could not index knowledge" }, { status: 500 });
  }
}

// DELETE: Remove specific knowledge item
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const result = await query("WITH removed AS (DELETE FROM crawled_pages p USING domains d WHERE p.domain_id = d.id AND p.id = $1 AND d.user_id = $2 RETURNING p.domain_id) UPDATE domains d SET pages_count = GREATEST(0, (SELECT count(*) FROM crawled_pages WHERE domain_id = d.id) - 1) FROM removed r WHERE d.id = r.domain_id RETURNING d.id", [id, user.id]);
    if (!result.rowCount) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err) {
    console.error("Knowledge DELETE API Error:", err);
    return NextResponse.json({ error: "Knowledge operation failed" }, { status: 500 });
  }
}
