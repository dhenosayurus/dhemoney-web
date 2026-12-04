// Optional Vercel proxy for Google Apps Script Web App.
// Set GAS_WEBAPP_URL & GAS_API_SECRET in Vercel Environment Variables
// so any device can open DheMoney without re-entering credentials.

export default async function handler(req, res) {
  const gasUrl = process.env.GAS_WEBAPP_URL;
  const gasSecret = process.env.GAS_API_SECRET;
  const proxyEnabled = Boolean(gasUrl && gasSecret);

  if (req.method === "GET" && req.query?.action === "status") {
    return res.status(200).json({
      success: true,
      data: { proxyEnabled }
    });
  }

  if (!proxyEnabled) {
    return res.status(503).json({
      success: false,
      error: "Vercel GAS proxy belum dikonfigurasi"
    });
  }

  try {
    if (req.method === "GET") {
      const usp = new URLSearchParams();
      for (const [k, v] of Object.entries(req.query || {})) {
        if (v !== undefined && v !== null && k !== "key") {
          usp.set(k, Array.isArray(v) ? v[0] : String(v));
        }
      }
      usp.set("key", gasSecret);

      const upstream = await fetch(`${gasUrl}?${usp.toString()}`, {
        method: "GET",
        redirect: "follow"
      });
      const json = await upstream.json();
      return res.status(upstream.ok ? 200 : 502).json(json);
    }

    if (req.method === "POST") {
      let body = req.body;
      if (typeof body === "string") {
        body = JSON.parse(body);
      }
      const payload = Object.assign({}, body || {}, { key: gasSecret });

      const upstream = await fetch(gasUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        redirect: "follow"
      });
      const json = await upstream.json();
      return res.status(upstream.ok ? 200 : 502).json(json);
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ success: false, error: "Method not allowed" });
  } catch (err) {
    return res.status(502).json({
      success: false,
      error: "Gagal menghubungi Google Apps Script: " + (err?.message || "Unknown error")
    });
  }
}
