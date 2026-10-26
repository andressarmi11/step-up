/**
 * Links that have to land in the app even on a computer, where every other
 * route shows only the landing (audit D-4): an invite (/u/<code>) and the
 * auth emails (password reset, sign-up confirmation). They used to show the
 * landing: the invite was never accepted and the reset token was lost.
 * main.tsx reads this once, before supabase-js clears the URL.
 */
export function isAppLink(path: string, query: string, base = import.meta.env.BASE_URL): boolean {
  return path.startsWith(`${base}u/`) || /(?:^|[#?&])(?:access_token|token_hash|code|error_description)=|type=recovery/.test(query);
}
