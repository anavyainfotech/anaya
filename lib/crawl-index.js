import { generateEmbedding } from "./gemini.js";

export async function embedCrawlPages(crawlData) {
  return Promise.all(crawlData.pages.map(async (page) => {
    const vector = await generateEmbedding(`Title: ${page.title}\nURL: ${page.url}\nContent: ${page.markdown}`);
    if (!vector) throw new Error("Could not generate page embedding");
    return { ...page, embedding: `[${vector.join(",")}]` };
  }));
}

export async function saveCrawlPages(db, userId, crawlData, embeddedPages) {
  let domainRecord;
  let savedPages;
  // Serialize simultaneous requests from the same account/domain.
  await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${userId}:${crawlData.domain}`]);
  const existing = await db.query("SELECT * FROM domains WHERE domain_name = $1 AND user_id = $2 LIMIT 1", [crawlData.domain, userId]);
  domainRecord = existing.rows[0];
  if (!domainRecord) {
    const inserted = await db.query(
      "INSERT INTO domains (domain_name, full_url, status, user_id) VALUES ($1, $2, 'crawled', $3) RETURNING *",
      [crawlData.domain, embeddedPages[0].url, userId]
    );
    domainRecord = inserted.rows[0];
  }
  savedPages = [];
  for (const page of embeddedPages) {
    const updated = await db.query(
      "UPDATE crawled_pages SET title = $1, markdown_content = $2, char_count = $3, embedding = $4::vector WHERE domain_id = $5 AND url = $6 RETURNING id",
      [page.title, page.markdown, page.char_count, page.embedding, domainRecord.id, page.url]
    );
    const id = updated.rows[0]?.id || (await db.query(
      "INSERT INTO crawled_pages (domain_id, url, title, markdown_content, char_count, embedding) VALUES ($1, $2, $3, $4, $5, $6::vector) RETURNING id",
      [domainRecord.id, page.url, page.title, page.markdown, page.char_count, page.embedding]
    )).rows[0].id;
    const { embedding, ...result } = page;
    savedPages.push({ ...result, id });
  }
  await db.query("UPDATE domains SET pages_count = (SELECT count(*) FROM crawled_pages WHERE domain_id = $1), status = CASE WHEN status = 'connected' THEN status ELSE 'crawled' END WHERE id = $1", [domainRecord.id]);
  return { domainRecord, savedPages };
}
