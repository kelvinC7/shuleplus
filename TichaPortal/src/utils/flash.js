/**
 * Cross-navigation flash messages.
 *
 * `logout()` reloads the app (`window.location.href = '/login'`), which would
 * destroy any toast fired just before the reload. Stash the message in
 * sessionStorage and let the destination page toast it on mount.
 */
const FLASH_KEY = 'tp_flash_message';

export function setFlash(message, variant = 'info') {
  if (!message) return;
  try {
    sessionStorage.setItem(FLASH_KEY, JSON.stringify({ message, variant }));
  } catch {
    /* sessionStorage unavailable — silently ignore */
  }
}

export function consumeFlash() {
  try {
    const raw = sessionStorage.getItem(FLASH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(FLASH_KEY);
    const parsed = JSON.parse(raw);
    return parsed?.message ? parsed : null;
  } catch {
    return null;
  }
}
