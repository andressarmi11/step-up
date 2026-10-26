/**
 * Location in the Android/iOS app, for "where this expense happened"
 * (coming). The system asks the first time; nothing runs in the background.
 */
import { Geolocation } from '@capacitor/geolocation';

/** Asks if needed; true when the app may read the location. */
export async function requestLocationPermission(): Promise<boolean> {
  const current = await Geolocation.checkPermissions();
  if (current.location === 'granted' || current.coarseLocation === 'granted') return true;
  const asked = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
  return asked.location === 'granted' || asked.coarseLocation === 'granted';
}

/** Where the phone is now, or null without permission or a fix. */
export async function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  if (!(await requestLocationPermission())) return null;
  try {
    const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10_000 });
    return { lat: coords.latitude, lng: coords.longitude };
  } catch {
    return null;
  }
}
