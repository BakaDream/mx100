const BATTERY_SCRIPT = '<script src="/battery-live.js"></script>';
const RSC_TYPE = "text/x-component; charset=utf-8";

function isRscRequest(request, url) {
  return (
    url.searchParams.has("_rsc") ||
    request.headers.get("rsc") === "1" ||
    request.headers.get("next-router-prefetch") === "1"
  );
}

function assetRequest(request, pathname) {
  const url = new URL(request.url);
  url.pathname = pathname;
  url.search = "";
  return new Request(url.toString(), request);
}

async function fetchAsset(request, env, pathname) {
  return env.ASSETS.fetch(assetRequest(request, pathname));
}

function responseWithBody(body, source, status = source.status) {
  const headers = new Headers(source.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(body, {
    status,
    statusText: source.statusText,
    headers,
  });
}

async function injectBattery(request, response) {
  if (!response.ok) return response;
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) return response;

  const html = await response.text();
  if (html.includes(BATTERY_SCRIPT) || !html.includes("</body>")) {
    return new Response(request.method === "HEAD" ? null : html, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  const body = html.replace("</body>", `${BATTERY_SCRIPT}</body>`);
  return responseWithBody(request.method === "HEAD" ? null : body, response);
}

async function setRscHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("content-type", RSC_TYPE);
  headers.set(
    "vary",
    "RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Url",
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function notFound(request, env) {
  const response = await fetchAsset(request, env, "/404");
  if (!response.ok) {
    return new Response("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return responseWithBody(
    request.method === "HEAD" ? null : response.body,
    response,
    404,
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let pathname = url.pathname;
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, "");

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    if (pathname === "/_next/image") {
      const raw = url.searchParams.get("url");
      if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
        return new Response("Bad image url", {
          status: 400,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      const target = new URL(raw, url.origin);
      return env.ASSETS.fetch(new Request(target.toString(), request));
    }

    if (pathname.endsWith(".txt") && isRscRequest(request, url)) {
      const response = await fetchAsset(request, env, pathname);
      if (!response.ok) return notFound(request, env);
      return setRscHeaders(response);
    }

    if (pathname === "" || pathname === "/" || pathname === "/index.html") {
      const rsc = isRscRequest(request, url);
      const response = await fetchAsset(
        request,
        env,
        rsc ? "/index.txt" : "/",
      );
      if (!response.ok) return notFound(request, env);
      return rsc ? setRscHeaders(response) : injectBattery(request, response);
    }

    if (
      pathname === "/detail" ||
      pathname === "/detail.html" ||
      pathname === "/detail/index.html"
    ) {
      const rsc = isRscRequest(request, url);
      const response = await fetchAsset(
        request,
        env,
        rsc ? "/detail.txt" : "/detail",
      );
      if (!response.ok) return notFound(request, env);
      return rsc ? setRscHeaders(response) : injectBattery(request, response);
    }

    const response = await env.ASSETS.fetch(request);
    if (response.status === 404) return notFound(request, env);
    return response;
  },
};
