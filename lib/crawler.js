import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";

export async function crawlWebsite(url, maxPages = 5) {
  const payload = { url, max_pages: maxPages };
  let data;
  const functionName = process.env.CRAWLER_LAMBDA_NAME;
  if (functionName) {
    const client = new LambdaClient({ region: process.env.CRAWLER_LAMBDA_REGION || process.env.AWS_REGION });
    try {
      const result = await client.send(new InvokeCommand({
        FunctionName: functionName,
        InvocationType: "RequestResponse",
        Payload: Buffer.from(JSON.stringify(payload)),
      }), { abortSignal: AbortSignal.timeout(48_000) });
      if (result.FunctionError) throw new Error("Crawler execution failed");
      data = JSON.parse(Buffer.from(result.Payload).toString("utf8"));
    } finally {
      client.destroy();
    }
  } else {
    const base = process.env.CRAWLER_API_URL || "http://127.0.0.1:8001";
    const response = await fetch(`${base.replace(/\/$/, "")}/crawl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(48_000),
    });
    data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Crawler service failed");
  }
  if (!data.success || !data.pages?.length) {
    throw new Error(data.error || "Crawler returned no readable pages");
  }
  return data;
}
