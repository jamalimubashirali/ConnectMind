export function safeNext(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return "/";
  try { const url = new URL(value,"http://local.invalid"); return url.origin === "http://local.invalid" ? url.pathname + url.search : "/"; } catch { return "/"; }
}
