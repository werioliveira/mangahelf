import { API_URL } from './config';

// Modo API é definido no build (EXPO_PUBLIC_API_URL). O usuário não escolhe
// servidor no app: um build corresponde a uma instância/CMS. Sem URL no build,
// cai no modo demonstração (mock) apenas para desenvolvimento local.
export function useApiMode(): boolean {
  return API_URL.length > 0;
}
