import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "site");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

const BATTERY_SCRIPT = '<script src="/battery-live.js"></script>';

function injectBatteryScript(buffer) {
  const html = buffer.toString("utf8");
  if (html.includes(BATTERY_SCRIPT) || !html.includes("</body>")) return buffer;
  return Buffer.from(html.replace("</body>", `${BATTERY_SCRIPT}</body>`));
}

function safePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const relative = path.posix
    .normalize("/" + decoded.replaceAll("\\", "/"))
    .replace(/^\/+/, "");
  const full = path.resolve(ROOT, relative);
  const rel = path.relative(ROOT, full);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return full;
}

async function fileInfo(file) {
  try {
    const info = await stat(file);
    return info.isFile() ? info : null;
  } catch {
    return null;
  }
}

async function sendFile(req, res, file, status = 200, contentType) {
  const info = await fileInfo(file);
  if (!info) {
    return send404(req, res);
  }
  const ext = path.extname(file).toLowerCase();
  const transform = ext === ".html" ? injectBatteryScript : null;
  const body = transform || req.method !== "HEAD" ? await readFile(file) : null;
  const content = body ? transform?.(body) ?? body : null;
  const headers = {
    "Content-Type": contentType || MIME[ext] || "application/octet-stream",
    "Content-Length": content ? content.length : info.size,
    "Cache-Control": file.includes(`${path.sep}_next${path.sep}static${path.sep}`)
      ? "public, max-age=31536000, immutable"
      : "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  res.writeHead(status, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(content || (await readFile(file)));
}

async function send404(req, res) {
  const file = path.join(ROOT, "404.html");
  const info = await fileInfo(file);
  if (!info) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(404, {
    "Content-Type": MIME[".html"],
    "Content-Length": info.size,
    "Cache-Control": "no-store",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(await readFile(file));
}

function isRscRequest(req, url) {
  return (
    url.searchParams.has("_rsc") ||
    req.headers["rsc"] === "1" ||
    req.headers["next-router-prefetch"] === "1"
  );
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    let pathname = url.pathname;
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, "");

    // Next.js image optimizer is absent in a static export. Resolve the
    // original image from the `url` query parameter instead.
    if (pathname === "/_next/image") {
      const raw = url.searchParams.get("url");
      if (!raw || !raw.startsWith("/")) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad image url");
        return;
      }
      const file = safePath(raw.split("?")[0]);
      if (!file) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad image path");
        return;
      }
      await sendFile(req, res, file);
      return;
    }

    // Next.js App Router fetches RSC payloads from `<route>.txt`.
    if (pathname.endsWith(".txt") && isRscRequest(req, url)) {
      const file = safePath(pathname);
      if (!file) return send404(req, res);
      res.setHeader(
        "Vary",
        "RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Url",
      );
      await sendFile(req, res, file, 200, "text/x-component; charset=utf-8");
      return;
    }

    if (pathname === "" || pathname === "/" || pathname === "/index.html") {
      const file = isRscRequest(req, url)
        ? path.join(ROOT, "index.txt")
        : path.join(ROOT, "index.html");
      await sendFile(
        req,
        res,
        file,
        200,
        isRscRequest(req, url) ? "text/x-component; charset=utf-8" : undefined,
      );
      return;
    }

    if (
      pathname === "/detail" ||
      pathname === "/detail.html" ||
      pathname === "/detail/index.html"
    ) {
      const file = isRscRequest(req, url)
        ? path.join(ROOT, "detail.txt")
        : path.join(ROOT, "detail.html");
      await sendFile(
        req,
        res,
        file,
        200,
        isRscRequest(req, url) ? "text/x-component; charset=utf-8" : undefined,
      );
      return;
    }

    const file = safePath(pathname);
    if (!file) return send404(req, res);
    if (await fileInfo(file)) {
      await sendFile(req, res, file);
      return;
    }
    if (await fileInfo(path.join(file, "index.html"))) {
      await sendFile(req, res, path.join(file, "index.html"));
      return;
    }
    return send404(req, res);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end("Internal server error");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`MX100 离线驱动已启动: http://${HOST}:${PORT}/`);
  console.log("请使用 Chrome 或 Edge 打开；不要用 file:// 直接打开页面。");
});
