module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const query = Array.isArray(req.query.q) ? req.query.q[0] : req.query.q;
  if (typeof query !== "string" || !query.trim() || query.length > 250) {
    return res.status(400).json({ error: "Provide a search query of up to 250 characters" });
  }

  const requestedLimit = Number(Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit);
  const limit = Number.isInteger(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 50;
  const upstreamUrl = new URL("https://natinfo.app/api/natinfs/search/");
  upstreamUrl.searchParams.set("q", query);
  upstreamUrl.searchParams.set("limit", String(limit));

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    const body = await upstream.text();
    const contentType = upstream.headers.get("content-type");

    res.status(upstream.status);
    if (contentType) res.setHeader("Content-Type", contentType);
    return res.send(body);
  } catch (error) {
    console.error("NATINFo upstream request failed:", error);
    const message = error.name === "TimeoutError"
      ? "NATINFo n'a pas répondu dans le délai de 10 secondes."
      : "Impossible de joindre le service NATINFo depuis le proxy.";
    return res.status(502).json({ error: message });
  }
};
