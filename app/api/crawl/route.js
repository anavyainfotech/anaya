import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { generateEmbedding } from "@/lib/gemini";

export async function POST(request) {
  try {
    const { domain } = await request.json();
    if (!domain) {
      return NextResponse.json({ error: "Domain is required" }, { status: 400 });
    }

    const user = await getServerUser();

    // Call Crawl4AI microservice
    const crawlerBase = process.env.CRAWLER_API_URL || "http://127.0.0.1:8001";
    const crawlResponse = await fetch(`${crawlerBase}/crawl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: domain, max_pages: 5 }),
    });

    if (!crawlResponse.ok) {
      const err = await crawlResponse.text();
      return NextResponse.json({ error: "Crawler service failed: " + err }, { status: 500 });
    }

    const crawlData = await crawlResponse.json();

    // 1. Check if domain already exists for this user (or globally)
    let domainRecord = null;
    if (user?.id) {
      const { rows } = await query(
        "SELECT * FROM domains WHERE domain_name = $1 AND user_id = $2 LIMIT 1",
        [crawlData.domain, user.id]
      );
      domainRecord = rows[0] || null;
    } else {
      const { rows } = await query(
        "SELECT * FROM domains WHERE domain_name = $1 LIMIT 1",
        [crawlData.domain]
      );
      domainRecord = rows[0] || null;
    }

    if (domainRecord) {
      await query(
        "UPDATE domains SET pages_count = $1, status = 'crawled', created_at = NOW() WHERE id = $2",
        [crawlData.total_crawled, domainRecord.id]
      );
      await query("DELETE FROM crawled_pages WHERE domain_id = $1", [domainRecord.id]);
    } else {
      const { rows } = await query(
        `INSERT INTO domains (domain_name, full_url, status, pages_count, user_id)
         VALUES ($1, $2, 'crawled', $3, $4)
         RETURNING *`,
        [crawlData.domain, "https://" + crawlData.domain, crawlData.total_crawled, user?.id || null]
      );
      domainRecord = rows[0] || null;
    }

    // 2. Insert clean crawled pages with Real Gemini Vector Embeddings
    if (domainRecord && crawlData.pages?.length > 0) {
      await Promise.all(
        crawlData.pages.map(async (p) => {
          let vector = null;
          try {
            const textToEmbed = `Title: ${p.title || ""}\nURL: ${p.url}\nContent: ${p.markdown || ""}`;
            vector = await generateEmbedding(textToEmbed);
          } catch (embedErr) {
            console.error("Embedding generation failed for:", p.url, embedErr);
          }

          const vectorLiteral = vector ? `[${vector.join(",")}]` : null;
          try {
            await query(
              `INSERT INTO crawled_pages (domain_id, url, title, markdown_content, char_count, embedding)
               VALUES ($1, $2, $3, $4, $5, $6::vector)`,
              [
                domainRecord.id,
                p.url,
                p.title || p.url,
                p.markdown || "",
                p.char_count || 0,
                vectorLiteral,
              ]
            );
          } catch (pageSaveErr) {
            console.error("Failed to save crawled page in Postgres:", pageSaveErr);
          }
        })
      );
    }

    return NextResponse.json({
      success: true,
      domain: crawlData.domain,
      domain_id: domainRecord?.id,
      total_crawled: crawlData.total_crawled,
      pages: crawlData.pages,
    });
  } catch (error) {
    console.error("Crawl API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
