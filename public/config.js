export const origin = "https://cxgotngskrcnxbhyhqah.supabase.co";
export const apiKey = "sb_publishable_Fjiooshj4Jw4qTsqL9s1hg_nllpLc1n";
// Versão do layout: conteúdo salvo no editor com outra versão é ignorado até ser salvo de novo.
export const layout = "2026-12-14";
// Aceita @usuario, usuario ou link do perfil. Devolve "" quando vazio ou inválido.
export function instagramUrl(value) {
  const user = String(value ?? "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  return /^[a-z0-9._]{1,30}$/i.test(user) ? "https://www.instagram.com/" + user + "/" : "";
}
