import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList } from "node:net";

const blocked = new BlockList();
for (const [address, prefix] of [["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],["224.0.0.0",3]]) blocked.addSubnet(address,prefix);

export async function fetchPublicHtml(url, redirects = 0) {
  const target = new URL(url);
  if (target.protocol !== "https:" || target.username || target.password || target.port || redirects > 3) throw new Error("Invalid website");
  const addresses = await lookup(target.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some(entry => blocked.check(entry.address))) throw new Error("Website must resolve to a public address");
  const result = await new Promise((resolve, reject) => {
    const req = request(target, {
      family: 4,
      lookup: (_host, options, callback) => options.all ? callback(null, [addresses[0]]) : callback(null, addresses[0].address, 4),
      headers: { "User-Agent": "AnayaBot-Verifier/1.0" },
      signal: AbortSignal.timeout(8000),
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        resolve({ redirect: res.headers.location });
        return;
      }
      if (res.statusCode !== 200) { res.destroy(); reject(new Error("Website unavailable")); return; }
      let bytes = 0;
      const chunks = [];
      res.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > 2_000_000) { req.destroy(new Error("Website too large")); return; }
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
  return result.redirect ? fetchPublicHtml(new URL(result.redirect, target).href, redirects + 1) : result.html;
}
