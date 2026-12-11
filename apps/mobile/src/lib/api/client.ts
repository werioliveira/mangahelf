import createClient from 'openapi-fetch';
import Constants from 'expo-constants';
import type { paths } from './schema';
import { clearToken, getSavedServerUrl, getToken, saveServerUrl } from '../auth';
import { API_URL } from '../config';

type ApiClient = ReturnType<typeof createClient<paths>>;

let clientPromise: Promise<ApiClient> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

export async function getApiBaseUrl(): Promise<string> {
  const saved = await getSavedServerUrl();
  return saved ?? API_URL;
}

export async function getApiClient(): Promise<ApiClient> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const baseUrl = await getApiBaseUrl();
      const client = createClient<paths>({ baseUrl });
      client.use({
        async onRequest({ request }) {
          const token = await getToken();
          if (token) {
            request.headers.set('Authorization', `Bearer ${token}`);
          }
          request.headers.set('X-Client', 'mobile');
          request.headers.set('X-App-Version', Constants.expoConfig?.version ?? '1.0.0');
          return request;
        },
        async onResponse({ response }) {
          if (response.status === 401) {
            await clearToken();
            unauthorizedHandler?.();
          }
          return response;
        },
      });
      return client;
    })();
  }
  return clientPromise;
}

export async function setApiServerUrl(url: string): Promise<void> {
  await saveServerUrl(url);
  clientPromise = null;
}
