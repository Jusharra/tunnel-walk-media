import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const configured = Boolean(url && key);
export const supabase = configured
  ? createClient(url!, key!, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: !window.location.pathname.startsWith("/admin/connect/"),
      },
    })
  : null;

export type Episode = {
  id: string;
  title: string;
  episode_number: number;
  stage: string;
  content_version: number;
  updated_at: string;
  logline: string | null;
};

export type ReviewDecision = "approved" | "revision_requested" | "rejected";
export type ReviewKind = "story" | "production" | "release";

export async function getEpisodes(): Promise<{ episodes: Episode[]; role: string }> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.functions.invoke("admin-episodes", { method: "GET" });
  if (error) throw new Error(error.message || "Could not load episodes.");
  if (!data || !Array.isArray(data.episodes)) throw new Error(data?.error ?? "Unexpected server response");
  return data as { episodes: Episode[]; role: string };
}

export async function reviewEpisode(
  episode_id: string, version: number, kind: ReviewKind,
  decision: ReviewDecision, note: string,
) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.functions.invoke("admin-episodes", {
    method: "POST", body: { episode_id, version, kind, decision, note: note.trim() || null },
  });
  if (error) throw new Error(error.message || "Review could not be saved.");
  if (data?.error) throw new Error(data.detail || data.error);
  return data;
}
