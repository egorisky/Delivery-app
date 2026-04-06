/**
 * PayMe credentials — never hardcode.
 *
 *   firebase functions:secrets:set PAYME_API_KEY
 *
 * When implementing real HTTP calls, attach the secret to each callable:
 *   onCall({ region: PAYMENTS_REGION, secrets: [paymeApiKey] }, handler)
 * and use: createPayMeClient(paymeApiKey.value())
 */
import { defineSecret } from 'firebase-functions/params';

export const paymeApiKey = defineSecret('PAYME_API_KEY');
