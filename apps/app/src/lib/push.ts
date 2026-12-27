import { Platform } from 'react-native';
import { api } from './api';

/**
 * Browser push (Web Push + public/sw.js). On iPhone and iPad it only exists once the site was added to the
 * Home Screen. The iOS/Android builds don't have push yet; they poll while open.
 */
export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on';

const supported = () =>
  Platform.OS === 'web' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const isAppleMobile = () =>
  Platform.OS === 'web' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** the current registration without waiting for one that will never come */
const registration = async () => (supported() ? ((await navigator.serviceWorker.getRegistration('/')) ?? null) : null);

/** VAPID key as bytes (base64url → Uint8Array) */
function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '='));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return isAppleMobile() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** call from a tap: browsers only show the permission question after one */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return pushState();
  if ((await Notification.requestPermission()) !== 'granted') return pushState();
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await api.call('pushKey');
  let sub = await reg.pushManager.getSubscription();
  const known = sub?.options.applicationServerKey;
  // the server's key can change (new database); a subscription made for the old one would never arrive
  if (sub && known && btoa(String.fromCharCode(...new Uint8Array(known))) !== btoa(String.fromCharCode(...keyBytes(publicKey)))) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  const { endpoint, keys } = sub.toJSON();
  await api.call('pushSubscribe', { body: { endpoint: endpoint!, keys: { p256dh: keys!.p256dh!, auth: keys!.auth! } } });
  return 'on';
}

/** stop notifications on this device; also done on sign-out so the next person doesn't see them */
export async function disablePush(): Promise<PushState> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) {
    await api.call('pushUnsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe();
  }
  return pushState();
}
