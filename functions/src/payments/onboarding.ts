import type { AxiosInstance } from 'axios';
import type { CallableRequest } from 'firebase-functions/v2/https';
import type { PaymentCallableResult, SellerOnboardingInput, SellerOnboardingSuccess } from './types';

/**
 * PayMe Seller (sub-merchant) registration for drivers receiving payouts.
 *
 * Stub: no HTTP. When implementing:
 * - POST PayMe seller creation / onboarding endpoint.
 * - Persist `paymeSellerId` on `profiles/{driverUid}`.
 * - Return hosted onboarding URL if PayMe provides one.
 *
 * Example placeholder:
 *   await http.post('/marketplace/sellers', { driver_uid, return_url, ... })
 */
export async function sellerCreateOnboardingRequest(
  _http: AxiosInstance | null,
  _request: CallableRequest,
  input: SellerOnboardingInput,
): Promise<PaymentCallableResult<SellerOnboardingSuccess>> {
  void _http;
  void _request;
  void input;
  return {
    ok: false,
    errorCode: 'NOT_IMPLEMENTED',
    message:
      'PayMe Seller onboarding not implemented. Wire createPayMeClient and PayMe sub-merchant creation REST API.',
  };
}
