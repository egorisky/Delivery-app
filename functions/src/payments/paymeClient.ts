import axios, { type AxiosInstance } from 'axios';
import {
  PAYME_API_BASE_URL,
  PAYME_API_KEY_HEADER,
  PAYME_API_KEY_PREFIX,
} from './constants';

/**
 * Axios client for PayMe marketplace REST endpoints.
 * Endpoint paths below are placeholders — align method + path + body with official PayMe API docs.
 */
export function createPayMeClient(apiKey: string): AxiosInstance {
  const trimmed = (apiKey ?? '').trim();
  if (!trimmed) {
    throw new Error('PAYME_API_KEY is empty (Secret Manager / defineSecret).');
  }

  return axios.create({
    baseURL: PAYME_API_BASE_URL.replace(/\/$/, ''),
    timeout: 45_000,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      [PAYME_API_KEY_HEADER]: `${PAYME_API_KEY_PREFIX}${trimmed}`,
    },
    validateStatus: (status) => status >= 200 && status < 500,
  });
}
