/** Platform detection for the iOS/Safari quirks. */
import { IS_NATIVE } from './native';

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !('MSStream' in window);
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/** Web Push. Not inside the Android/iOS app: there it will be native push. */
export function supportsPush(): boolean {
  return !IS_NATIVE && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
