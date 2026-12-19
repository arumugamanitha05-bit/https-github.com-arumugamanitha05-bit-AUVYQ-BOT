/**
 * Client-side URL validation helpers preventing unsafe schemes (`javascript:`, `data:`, `vbscript:`)
 * and enforcing safe external window opening (`noopener,noreferrer`).
 */

export function sanitizeExternalHttpUrl(rawUrl?: string | null): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function sanitizeSafeNavigationUrl(rawUrl?: string | null): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/community/media/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function openSafeExternalUrl(rawUrl?: string | null): boolean {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe || typeof window === 'undefined') return false;
  window.open(safe, '_blank', 'noopener,noreferrer');
  return true;
}

