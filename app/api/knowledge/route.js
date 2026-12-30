import { NextResponse } from "next/server";
import { query } from "@/lib/db";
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
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST: Add new knowledge entity (Website crawl, File, FAQs, or raw Text)
export async function POST(request) {
  try {
    const body = await request.json();
    const { type, domain, url, title, content, faqs, filename, max_pages } = body;

    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // 1. Locate or create domain record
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

    if (!domainRecord) {
      const { rows } = await query(
        `INSERT INTO domains (domain_name, full_url, status, pages_count, user_id)
         VALUES ($1, $2, 'crawled', 1, $3)
         RETURNING *`,
        [cleanDomain, "https://" + cleanDomain, user.id]
      );
      domainRecord = rows[0] || null;
    }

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
        ? faqs.map((f, i) => `### Q: ${f.question}\nA: ${f.answer}`).join("\n\n")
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
    const insertedRecords = await Promise.all(
      itemsToInsert.map(async (item) => {
        const vector = await generateEmbedding(`Title: ${item.title}\nURL: ${item.url}\nContent: ${item.markdown_content}`);
        if (!vector) throw new Error("Could not generate knowledge embedding");
        const vectorLiteral = `[${vector.join(",")}]`;
        const { rows } = await query(
          `INSERT INTO crawled_pages (domain_id, url, title, markdown_content, char_count, embedding)
           VALUES ($1, $2, $3, $4, $5, $6::vector) RETURNING id, domain_id, url, title, markdown_content, char_count, created_at`,
          [domainRecord.id, item.url, item.title, item.markdown_content, item.char_count, vectorLiteral]
        );
        return rows[0];
      })
    );

    return NextResponse.json({
      success: true,
      count: insertedRecords.length,
      records: insertedRecords,
    });
  } catch (error) {
    console.error("Knowledge POST API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// DELETE: Remove specific knowledge item
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const result = await query("DELETE FROM crawled_pages p USING domains d WHERE p.domain_id = d.id AND p.id = $1 AND d.user_id = $2", [id, user.id]);
    if (!result.rowCount) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err) {
    console.error("Knowledge DELETE API Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
