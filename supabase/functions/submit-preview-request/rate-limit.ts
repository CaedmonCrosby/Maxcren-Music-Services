export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip")
    || request.headers.get("x-real-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown"
  ).trim().slice(0, 128);
}

type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: { allowed?: boolean; retry_after?: number } | null; error: { message?: string } | null }>;
};

export async function enforceRateLimit(
  admin: RpcClient,
  bucket: string,
  subject: string,
  max: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const { data, error } = await admin.rpc("claim_edge_rate_limit", {
    p_bucket: bucket,
    p_subject: String(subject || "unknown").slice(0, 320),
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.warn("claim_edge_rate_limit failed:", error.message);
    return { allowed: true, retryAfter: 0 };
  }
  return {
    allowed: data?.allowed !== false,
    retryAfter: Number(data?.retry_after) || 0,
  };
}
