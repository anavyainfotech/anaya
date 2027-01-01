import { query } from "./db.js";
import { generateEmbedding } from "./gemini.js";

const STOP_WORDS = new Set("a an the i me my you your we our is are was be do does did can could would should will what which who how when where why about tell please more much of to in on for with and or from this that it as at ka ki ke ko kya hai hain h kaise batao bataiye mujhe aap apka apki apke aur mein se par".split(" "));
const SEARCH_LIMIT = 12;
const CONTEXT_LIMIT = 4;

function getTerms(text) {
  return [...new Set(text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])]
    .filter(term => term.length >= 2 && !STOP_WORDS.has(term))
    .slice(0, 24);
}

export async function searchKnowledge(domainId, text, vector = null) {
  const terms = getTerms(text);
  const keywordSearch = terms.length ? query(
    `WITH candidates AS (
       SELECT p.id, p.title, p.url, p.markdown_content, p.created_at,
         (SELECT COALESCE(sum(
           CASE WHEN length(term) = 2 THEN
             CASE WHEN to_tsvector('simple', COALESCE(p.title, '')) @@ plainto_tsquery('simple', term) THEN 4 ELSE 0 END +
             CASE WHEN to_tsvector('simple', COALESCE(p.markdown_content, '')) @@ plainto_tsquery('simple', term) THEN 1 ELSE 0 END
           ELSE
             CASE WHEN position(term IN lower(COALESCE(p.title, ''))) > 0 THEN 4 ELSE 0 END +
             CASE WHEN position(term IN lower(COALESCE(p.markdown_content, ''))) > 0 THEN 1 ELSE 0 END
           END), 0) FROM unnest($2::text[]) AS term) AS score
       FROM crawled_pages p WHERE p.domain_id = $1
     ) SELECT id, title, url, markdown_content FROM candidates
       WHERE score > 0 ORDER BY score DESC, created_at DESC, id LIMIT $3`,
    [domainId, terms, SEARCH_LIMIT]
  ).then(result => result.rows) : Promise.resolve([]);

  const vectorSearch = vector ? query(
    `SELECT id, title, url, markdown_content FROM crawled_pages
     WHERE domain_id = $1 AND embedding IS NOT NULL AND 1 - (embedding <=> $2::vector) > 0.35
     ORDER BY embedding <=> $2::vector LIMIT $3`,
    [domainId, `[${vector.join(",")}]`, SEARCH_LIMIT]
  ).then(result => result.rows).catch(error => {
    console.warn("Vector retrieval failed", error.code || error.name);
    return [];
  }) : Promise.resolve([]);

  const [keywords, semantic] = await Promise.all([keywordSearch, vectorSearch]);
  const ranked = new Map();
  // Reciprocal rank fusion rewards documents returned by both search methods.
  for (const results of [keywords, semantic]) {
    results.forEach((page, index) => {
      const candidate = ranked.get(page.id) || { page, score: 0, matches: 0 };
      candidate.score += 1 / (60 + index + 1);
      candidate.matches++;
      ranked.set(page.id, candidate);
    });
  }
  const documents = [...ranked.values()]
    .sort((a, b) => b.score - a.score || b.matches - a.matches)
    .slice(0, CONTEXT_LIMIT)
    .map(candidate => candidate.page);

  return {
    documents,
    mode: keywords.length && semantic.length ? "hybrid" : semantic.length ? "vector" : keywords.length ? "keyword" : "none",
    keywordMatches: keywords.length,
    vectorMatches: semantic.length,
  };
}

export async function retrieveKnowledge(domainId, text) {
  let vector = null;
  try {
    vector = await generateEmbedding(text, { timeoutMs: 7_000 });
  } catch (error) {
    console.warn("Query embedding unavailable", error.status || error.name);
  }
  return searchKnowledge(domainId, text, vector);
}
