import { checkRateLimit } from "@vercel/firewall";

// Use the platform deployment hostname, never the incoming Host header.
export async function hostedLimit(req: Request, env = process.env, check = checkRateLimit): Promise<"busy" | "rate" | null> {
  if (env.VERCEL !== "1") return null;
  const host = env.VERCEL_URL;
  const ip = req.headers.get("x-real-ip");
  if (!host || !/^[a-z0-9-]+\.vercel\.app$/i.test(host) || !ip) return "busy";
  try {
    for (const [rule, key] of [["mapper-client", ip], ["mapper-total", "all"]]) {
      const result = await check(rule, { headers: { host }, rateLimitKey: key, timeout: 1500 });
      if (result.error || typeof result.rateLimited !== "boolean") return "busy";
      if (result.rateLimited) return rule === "mapper-client" ? "rate" : "busy";
    }
    return null;
  } catch {
    return "busy";
  }
}
