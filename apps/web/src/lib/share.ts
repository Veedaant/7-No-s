export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  // Legacy fallback: works on plain http:// (e.g. testing from a phone on the LAN).
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export const inviteLink = (code: string) => `${window.location.origin}/join/${code}`;

/** Uses the Web Share API when available, otherwise copies the link. Returns what happened. */
export async function shareInvite(code: string): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  const url = inviteLink(code);
  if (canNativeShare()) {
    try {
      await navigator.share({ title: "Join my 7 No's game", text: `Join my 7 No's game! Room code: ${code}`, url });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled';
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}
