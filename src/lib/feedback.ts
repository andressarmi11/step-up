/**
 * "Escríbenos" (auditoría 1.3.0, propuesta 8): a mailto with the version, the
 * platform and the screen already filled in, and one question. Email is the
 * only contact channel (legal), and nothing is sent unless the person sends it.
 */
import { IS_NATIVE } from './native';

/** Same address as the legal pages (features/legal/documents.ts). */
export const CONTACT_EMAIL = 'andresarmi11@gmail.com';

function platform(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const os = /android/i.test(ua) ? 'Android' : /iphone|ipad|ipod/i.test(ua) ? 'iPhone' : 'Web';
  return IS_NATIVE ? `${os} (app)` : os;
}

export function feedbackHref(subject: string, question: string, screen: string, labels: { version: string; platform: string; screen: string }): string {
  const version = import.meta.env.VITE_APP_VERSION as string;
  const body = `${question}\n\n\n—\n${labels.version}: ${version}\n${labels.platform}: ${platform()}\n${labels.screen}: ${screen}`;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${subject} · v${version}`)}&body=${encodeURIComponent(body)}`;
}
