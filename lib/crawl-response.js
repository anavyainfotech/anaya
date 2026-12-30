export async function readCrawlResponse(response, onStep = () => {}) {
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !type.includes("application/x-ndjson")) {
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) throw new Error(result?.error || "Failed to complete website crawl.");
    return result;
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Website scan response is unavailable.");
  const decoder = new TextDecoder();
  let buffer = "";
  let result;
  function processLine(line) {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === "step" && event.text) onStep(event.text);
    else if (event.type === "error") throw new Error(event.error || "Crawl failed");
    else if (event.type === "done") result = event;
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      lines.forEach(processLine);
    }
    processLine(buffer + decoder.decode());
  } finally {
    reader.releaseLock();
  }
  if (!result?.success) throw new Error("Failed to complete website crawl.");
  return result;
}
