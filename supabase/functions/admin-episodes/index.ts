import { withSupabase } from "npm:@supabase/server@1";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers });
}
export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    const actorId = ctx.userClaims?.id;
    if (!actorId) return json({ error: "Authentication required" }, 401);
    const { data: member, error: memberError } = await ctx.supabase
      .from("admin_members")
      .select("role")
      .eq("user_id", actorId)
      .maybeSingle();
    if (memberError) return json({ error: "Member lookup failed" }, 500);
    if (!member) return json({ error: "Not a Tunnel Walk Media administrator" }, 403);

    if (req.method === "GET") {
      const { data, error } = await ctx.supabase
        .from("episodes")
        .select("id,title,episode_number,stage,content_version,updated_at,logline")
        .order("episode_number", { ascending: true }).limit(100);
      if (error) return json({ error: "Failed to fetch episodes" }, 500);
      return json({ episodes: data, role: member.role });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (!["owner", "editor"].includes(member.role)) {
      return json({ error: "Reviewer permission required" }, 403);
    }
    let payload: Record<string, unknown>;
    try { payload = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
    const { episode_id, version, kind, decision, note } = payload;
    if (
      typeof episode_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(episode_id) ||
      !Number.isInteger(version) || Number(version) < 1 ||
      !["story", "production", "release"].includes(String(kind)) ||
      !["approved", "rejected", "revision_requested"].includes(String(decision)) ||
      (note != null && (typeof note !== "string" || note.length > 2000))
    ) return json({ error: "Invalid review fields" }, 400);

    // ctx.supabaseAdmin is the privileged client; the signed-in identity
    // and reviewer role have been verified above. RPC provides atomic review.
    const { data, error } = await ctx.supabaseAdmin.rpc("review_episode", {
      p_episode_id: episode_id,
      p_version: version,
      p_kind: kind,
      p_decision: decision,
      p_actor: actorId,
      p_note: note ?? null,
    });
    if (error) return json({ error: "Review failed", detail: error.message }, 409);
    return json({ review: data });
  }),
};
