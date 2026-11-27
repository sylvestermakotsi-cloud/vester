export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  const backend = process.env.BACKEND_URL;

  if (!backend) {
    return res.status(500).json({
      error: "BACKEND_URL is not configured.",
    });
  }

  try {
    const headers = new Headers();

    for (const [key, value] of Object.entries(req.headers)) {
      if (
        value &&
        !["host", "connection", "content-length", "transfer-encoding"].includes(
          key.toLowerCase()
        )
      ) {
        headers.set(key, Array.isArray(value) ? value.join(", ") : value);
      }
    }

    let body;

    if (!["GET", "HEAD"].includes(req.method)) {
      const chunks = [];

      for await (const chunk of req) {
        chunks.push(Buffer.from(chunk));
      }

      body = Buffer.concat(chunks);
    }

    const target =
      backend.replace(/\/+$/, "") + req.url;

    const response = await fetch(target, {
      method: req.method,
      headers,
      body,
      redirect: "manual",
    });

    const responseHeaders = {};

    for (const [key, value] of response.headers.entries()) {
      if (!["connection", "transfer-encoding", "content-length", "set-cookie"].includes(key.toLowerCase())) {
        responseHeaders[key] = value;
      }
    }

    const cookies = response.headers.getSetCookie?.() || [];

    if (cookies.length) {
      responseHeaders["set-cookie"] = cookies;
    }

    res.writeHead(response.status, responseHeaders);

    if (req.method === "HEAD") {
      return res.end();
    }

    const data = Buffer.from(await response.arrayBuffer());
    return res.end(data);
  } catch (error) {
    console.error("Backend proxy error:", error);

    return res.status(502).json({
      error: "Could not connect to the VESTER backend.",
    });
  }
}
