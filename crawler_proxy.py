import asyncio
import ipaddress
import socket
from contextlib import asynccontextmanager
from urllib.parse import urlsplit


async def public_addresses(host, port):
    if not host or port not in (80, 443):
        raise ValueError("Only public HTTP and HTTPS destinations are allowed")
    results = await asyncio.wait_for(
        asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM), 4
    )
    addresses = list(dict.fromkeys(item[4][0] for item in results))
    if not addresses or any(not ipaddress.ip_address(ip).is_global for ip in addresses):
        raise ValueError("Private and reserved network destinations are blocked")
    return addresses


async def relay(reader, writer):
    while data := await reader.read(65536):
        writer.write(data)
        await writer.drain()


async def proxy_connection(reader, writer):
    upstream = None
    transfers = []
    try:
        raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 5)
        request_line, *headers = raw.decode("latin-1").split("\r\n")
        method, target, version = request_line.split(" ", 2)
        connect = method == "CONNECT"
        parsed = urlsplit("https://" + target if connect else target)
        if parsed.scheme not in ("http", "https") or parsed.username or parsed.password:
            raise ValueError("Invalid proxy destination")
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        addresses = await public_addresses(parsed.hostname, port)
        for address in addresses:
            try:
                remote_reader, upstream = await asyncio.wait_for(asyncio.open_connection(address, port), 5)
                break
            except (OSError, asyncio.TimeoutError):
                continue
        if upstream is None:
            raise OSError("Destination unavailable")
        if connect:
            writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            await writer.drain()
        else:
            path = parsed.path or "/"
            if parsed.query:
                path += "?" + parsed.query
            filtered = [h for h in headers if h and h.split(":", 1)[0].lower() not in ("proxy-authorization", "proxy-connection", "connection")]
            upstream.write((f"{method} {path} {version}\r\n" + "\r\n".join(filtered) + "\r\nConnection: close\r\n\r\n").encode("latin-1"))
            await upstream.drain()
        transfers = [asyncio.create_task(relay(reader, upstream)), asyncio.create_task(relay(remote_reader, writer))]
        await asyncio.wait(transfers, return_when=asyncio.FIRST_COMPLETED, timeout=45)
    except (ValueError, OSError, asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
        if upstream is None:
            writer.write(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
            try:
                await writer.drain()
            except OSError:
                pass
    finally:
        for task in transfers:
            task.cancel()
        if transfers:
            await asyncio.gather(*transfers, return_exceptions=True)
        if upstream:
            upstream.close()
        writer.close()


@asynccontextmanager
async def public_web_proxy():
    tasks = set()

    def start(reader, writer):
        task = asyncio.create_task(proxy_connection(reader, writer))
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    server = await asyncio.start_server(start, "127.0.0.1", 0)
    try:
        yield f"http://127.0.0.1:{server.sockets[0].getsockname()[1]}"
    finally:
        server.close()
        await server.wait_closed()
        for task in list(tasks):
            task.cancel()
        await asyncio.gather(*list(tasks), return_exceptions=True)
