import asyncio
import io
import os
import time
from urllib.parse import urlsplit, urlunsplit

from crawl4ai import AsyncWebCrawler, BrowserConfig, CacheMode, CrawlerRunConfig
from crawl4ai.async_configs import ProxyConfig
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
import pypdf
import uvicorn

from crawler_proxy import public_addresses, public_web_proxy

app = FastAPI(title="Anaya Crawl4AI Engine & Doc Parser")


class CrawlRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    max_pages: int = Field(default=5, ge=1, le=10)


@app.get("/health")
def health():
    return {"status": "ok", "service": "crawl4ai & doc_parser"}


@app.post("/parse-pdf")
async def parse_pdf(file: UploadFile = File(...)):
    try:
        content = await file.read(5 * 1024 * 1024 + 1)
        if len(content) > 5 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="PDF exceeds 5 MB")
        reader = pypdf.PdfReader(io.BytesIO(content))
        extracted = [f"--- Page {i + 1} ---\n{text}" for i, page in enumerate(reader.pages) if (text := page.extract_text())]
        full_text = "\n\n".join(extracted)
        return {"success": True, "filename": file.filename, "pages_count": len(reader.pages), "char_count": len(full_text), "text": full_text[:20000]}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="PDF extraction failed")


def normalize_url(value):
    raw = value.strip()
    if "://" not in raw:
        raw = "https://" + raw
    parsed = urlsplit(raw)
    if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Enter a public HTTP or HTTPS website URL")
    if parsed.port not in (None, 80, 443):
        raise ValueError("Only standard web ports are supported")
    return urlunsplit((parsed.scheme, parsed.netloc.lower(), parsed.path or "/", parsed.query, ""))


def page_data(result, url):
    if not result.success or not result.markdown:
        return None
    markdown = str(result.markdown.raw_markdown or "").strip()[:8000]
    if not markdown:
        return None
    return {"url": url, "title": (result.metadata or {}).get("title") or url, "markdown": markdown, "char_count": len(markdown), "status": "success"}


@app.post("/crawl")
async def crawl_site(req: CrawlRequest):
    started = time.monotonic()
    try:
        raw_url = normalize_url(req.url)
        parsed = urlsplit(raw_url)
        await public_addresses(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except (ValueError, OSError, asyncio.TimeoutError) as error:
        raise HTTPException(status_code=400, detail=str(error) or "Website is unavailable")

    pages = []
    async with public_web_proxy() as proxy:
        browser = BrowserConfig(
            headless=True, verbose=False, java_script_enabled=True, ignore_https_errors=False,
            proxy_config=ProxyConfig(server=proxy),
            extra_args=["--proxy-bypass-list=<-loopback>", "--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-dev-shm-usage", "--no-zygote"],
        )
        config = CrawlerRunConfig(cache_mode=CacheMode.BYPASS, page_timeout=12000,
                                  delay_before_return_html=0.8, exclude_all_images=True,
                                  remove_forms=True, verbose=False)
        async with AsyncWebCrawler(config=browser) as crawler:
            async def block_heavy_resources(page, context, **kwargs):
                if not getattr(context, "_anaya_resource_filter", False):
                    async def filter_request(route):
                        if route.request.resource_type in ("image", "font", "media"):
                            await route.abort()
                        else:
                            await route.continue_()
                    await context.route("**/*", filter_request)
                    context._anaya_resource_filter = True
                return page

            crawler.crawler_strategy.set_hook("on_page_context_created", block_heavy_resources)
            try:
                main_result = await asyncio.wait_for(crawler.arun(url=raw_url, config=config), 16)
            except asyncio.TimeoutError:
                raise HTTPException(status_code=504, detail="Website did not respond in time")
            main_page = page_data(main_result, raw_url)
            if not main_page:
                print(f"Crawl result: status={main_result.status_code}, success={main_result.success}, error={main_result.error_message}")
                raise HTTPException(status_code=422, detail="Website returned no readable content")
            pages.append(main_page)
            allowed_hosts = {parsed.hostname, urlsplit(main_result.redirected_url or raw_url).hostname}
            links = []
            for link in main_result.links.get("internal", []):
                try:
                    href = normalize_url(link.get("href") or "")
                    if urlsplit(href).hostname in allowed_hosts and href != raw_url and href != normalize_url(main_result.redirected_url or raw_url) and href not in links:
                        links.append(href)
                except ValueError:
                    continue
            semaphore = asyncio.Semaphore(3)

            async def crawl_page(url):
                async with semaphore:
                    try:
                        result = await crawler.arun(url=url, config=config)
                        item = page_data(result, url)
                        if item:
                            pages.append(item)
                    except Exception:
                        pass

            tasks = [asyncio.create_task(crawl_page(url)) for url in links[:req.max_pages - 1]]
            if tasks:
                _, pending = await asyncio.wait(tasks, timeout=max(0, 30 - (time.monotonic() - started)))
                for task in pending:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)

    return {"success": True, "domain": parsed.netloc.lower(), "total_crawled": len(pages), "pages": pages,
            "duration_ms": round((time.monotonic() - started) * 1000)}


def lambda_handler(event, context):
    try:
        return asyncio.run(crawl_site(CrawlRequest.model_validate(event)))
    except HTTPException as error:
        return {"success": False, "status": error.status_code, "error": error.detail}
    except Exception as error:
        print(f"Crawler failure: {type(error).__name__}: {error}")
        return {"success": False, "status": 500, "error": "Crawler failed"}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8001")))
