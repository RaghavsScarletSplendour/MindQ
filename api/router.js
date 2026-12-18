import { dispatch } from "../snapshots.js";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    if (process.env.MINDQ_STORAGE !== "blob" || !process.env.PUBLIC_ORIGIN)
      throw Error("Missing configuration");
    const url = new URL(req.url, "http://localhost");
    const route = req.query?.__route ?? url.searchParams.get("__route");
    if (route && typeof route === "string") {
      url.pathname = "/" + route;
      url.searchParams.delete("__route");
    }
    if (
      !/^\/(?:api\/[a-z]+|mcp|healthz|privacy|authorize|register|token|\.well-known\/[a-z-]+(?:\/mcp)?)$/.test(
        url.pathname,
      )
    )
      return res.status(404).end();
    const { host, origin, cookie, authorization, accept } = req.headers;
    const headers = {
      host,
      origin,
      cookie,
      authorization,
      accept,
      "content-type": req.headers["content-type"],
      "x-forwarded-for": req.headers["x-forwarded-for"],
      "mcp-protocol-version": req.headers["mcp-protocol-version"],
    };
    for (const k in headers) if (!headers[k]) delete headers[k];
    let payload;
    if (req.method === "POST") {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 40960) return res.status(413).end();
        chunks.push(Buffer.from(chunk));
      }
      payload = Buffer.concat(chunks);
    }
    const response = await dispatch({
      method: req.method,
      url: url.pathname + url.search,
      headers,
      payload,
    });
    for (const [k, v] of Object.entries(response.headers)) {
      if (
        ![
          "connection",
          "content-length",
          "transfer-encoding",
          "keep-alive",
        ].includes(k.toLowerCase())
      )
        res.setHeader(k, v);
    }
    res.statusCode = response.statusCode;
    res.end(response.rawPayload);
  } catch (error) {
    const frames = String(error.stack)
      .split("\n")
      .filter((x) => x.trim().startsWith("at "))
      .slice(0, 5);
    console.error(
      "MindQ request failed",
      error.name,
      error.code,
      error.constructor.name,
      frames.join(" "),
      String(error.message).match(/^(?:Vercel Blob: )?[a-zA-Z ]{1,70}/)?.[0],
    );
    res.statusCode = 503;
    res.end("MindQ temporarily unavailable");
  }
}
