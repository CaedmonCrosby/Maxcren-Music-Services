// @ts-nocheck
// Shared gate for jobs that use the service role. The public anon key is a
// valid JWT, so verify_jwt alone does not make these endpoints private.

export function bearerToken(request: Request) {
  return (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
}

export function secretsMatch(left: string, right: string) {
  const a = String(left || "");
  const b = String(right || "");
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function requireServiceRoleOrAdmin(request: Request, admin, serviceRoleKey: string) {
  const token = bearerToken(request);
  if (!token) return { ok: false as const, status: 401, error: "Authorization required." };
  if (secretsMatch(token, serviceRoleKey)) return { ok: true as const, via: "service" as const };

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.id) {
    return { ok: false as const, status: 401, error: "Authorization required." };
  }

  const { data: roleRow } = await admin
    .from("app_roles")
    .select("role")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (String(roleRow?.role || "") !== "admin") {
    return { ok: false as const, status: 403, error: "Admin access required." };
  }
  return { ok: true as const, via: "admin" as const };
}
