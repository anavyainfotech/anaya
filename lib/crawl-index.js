import { generateEmbedding } from "./gemini.js";

export async function embedCrawlPages(crawlData) {
  return Promise.all(crawlData.pages.map(async (page) => {
    const vector = await generateEmbedding(`Title: ${page.title}\nURL: ${page.url}\nContent: ${page.markdown}`);
    return { ...page, embedding: vector ? `[${vector.join(",")}]` : null };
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
      "UPDATE crawled_pages SET title = $1, markdown_content = $2, char_count = $3, embedding = CASE WHEN $4::vector IS NULL AND markdown_content IS NOT DISTINCT FROM $2 AND title IS NOT DISTINCT FROM $1 THEN embedding ELSE $4::vector END WHERE domain_id = $5 AND url = $6 RETURNING id, (embedding IS NOT NULL) AS indexed",
      [page.title, page.markdown, page.char_count, page.embedding, domainRecord.id, page.url]
    );
    const record = updated.rows[0] || (await db.query(
      "INSERT INTO crawled_pages (domain_id, url, title, markdown_content, char_count, embedding) VALUES ($1, $2, $3, $4, $5, $6::vector) RETURNING id, (embedding IS NOT NULL) AS indexed",
      [domainRecord.id, page.url, page.title, page.markdown, page.char_count, page.embedding]
    )).rows[0];
    const { embedding, ...result } = page;
    savedPages.push({ ...result, id: record.id, indexed: record.indexed, search_mode: record.indexed ? "vector" : "keyword" });
  }
  await db.query("UPDATE domains SET pages_count = (SELECT count(*) FROM crawled_pages WHERE domain_id = $1), status = CASE WHEN status = 'connected' THEN status ELSE 'crawled' END WHERE id = $1", [domainRecord.id]);
  return { domainRecord, savedPages };
}
