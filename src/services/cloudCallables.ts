/**
 * Callable Cloud Functions — use the Functions package entrypoint (not firebase.app().functions).
 * Default region in the native module is us-central1, matching functions/src/index.ts (TRIP_FN_REGION).
 */
import functions from '@react-native-firebase/functions';

export const CLOUD_FUNCTIONS_REGION = 'us-central1';

export function httpsCallableNamed(name: string) {
  return functions().httpsCallable(name);
}
