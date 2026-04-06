import type { AxiosInstance } from 'axios';
import type { CallableRequest } from 'firebase-functions/v2/https';
import type { EscrowJ5Input, EscrowJ5Success, PaymentCallableResult } from './types';

/**
 * PayMe J5: tokenize sender card + open delayed-capture hold before driver is approved.
 *
 * Stub: no HTTP. When implementing:
 * - POST PayMe endpoint for J5 / pre-auth (per PayMe docs).
 * - Body: amount, currency, buyer token, metadata.deliveryId, capture_delay / manual_capture flags as required.
 * - Store `paymeJ5TransactionId` on `deliveries/{deliveryId}`.
 *
 * Example placeholder path (replace with real PayMe path):
 *   await http.post('/marketplace/j5/authorize', { ... })
 */
export async function escrowCreateJ5Hold(
  _http: AxiosInstance | null,
  _request: CallableRequest,
  input: EscrowJ5Input,
): Promise<PaymentCallableResult<EscrowJ5Success>> {
  void _http;
  void _request;
  void input;
  return {
    ok: false,
    errorCode: 'NOT_IMPLEMENTED',
    message:
      'PayMe J5 escrow not implemented. Wire createPayMeClient(paymeApiKey.value()) and the PayMe J5 / tokenize REST flow.',
  };
}
