/**
 * QR может содержать:
 *   - сам qr_token (16 hex-символов);
 *   - URL с ?qr=<token> или ?qr_token=<token>;
 *   - URL вида /qr/<token> или /workstations/by-qr/<token>.
 */
export function parseQrPayload(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{4,128}$/.test(value)) return value;

  try {
    const url = new URL(value);
    const queryToken =
      url.searchParams.get("qr") ?? url.searchParams.get("qr_token");
    if (queryToken?.trim()) return queryToken.trim();
    const parts = url.pathname.split("/").filter(Boolean);
    const markerIndex = parts.findIndex(
      (part) => part === "qr" || part === "by-qr",
    );
    if (markerIndex >= 0) {
      const candidate = parts[markerIndex + 1];
      if (candidate) return decodeURIComponent(candidate);
    }
    return null;
  } catch {
    return null;
  }
}
