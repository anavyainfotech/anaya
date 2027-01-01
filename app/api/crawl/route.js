import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getServerUser } from "@/lib/amplify/server";
import { embedCrawlPages, saveCrawlPages } from "@/lib/crawl-index";
import { crawlWebsite } from "@/lib/crawler";

export async function POST(request) {
  try {
    const user = await getServerUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { domain, stream } = await request.json();
    if (typeof domain !== "string" || !domain.trim()) {
      return NextResponse.json({ error: "Domain is required" }, { status: 400 });
    }

    const runCrawl = async (emit) => {
      emit({ type: "step", text: `Connecting to ${domain.trim()}…` });
      const crawlData = await crawlWebsite(domain, 5);
      emit({ type: "step", text: `Extracted ${crawlData.pages.length} ${crawlData.pages.length === 1 ? "page" : "pages"} from ${crawlData.domain}` });

      emit({ type: "step", text: "Preparing searchable knowledge..." });
      const embeddedPages = await embedCrawlPages(crawlData);

      emit({ type: "step", text: "Saving to knowledge base…" });
      const pool = await getPool();
      const db = await pool.connect();
      let domainRecord;
      let savedPages;
      try {
        await db.query("BEGIN");
        ({ domainRecord, savedPages } = await saveCrawlPages(db, user.id, crawlData, embeddedPages));
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      } finally {
        db.release();
      }
      return { success: true, domain: crawlData.domain, domain_id: domainRecord.id, total_crawled: savedPages.length, pages: savedPages, vector_count: savedPages.filter(page => page.indexed).length, keyword_count: savedPages.filter(page => !page.indexed).length, duration_ms: crawlData.duration_ms };
    };

    if (stream) {
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          const send = (obj) => {
            controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
          };
          try {
            const result = await runCrawl(send);
            send({ type: "done", ...result });
          } catch (error) {
            console.error("Crawl Stream Error:", error);
            send({ type: "error", error: error.message || "Crawl failed" });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(readable, {
        headers: {
          "Content-Type": "application/x-ndjson",
          "Cache-Control": "no-cache",
        },
      });
    }

    const result = await runCrawl(() => {});
    return NextResponse.json(result);
  } catch (error) {
    console.error("Crawl API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
