// Fase mock: nenhuma chamada de rede real ainda.
// Quando a API for conectada, a URL da instância self-hosted virá da tela
// "Endereço do servidor" (plano §8) e será persistida localmente.
// EXPO_PUBLIC_API_URL serve apenas como padrão de desenvolvimento.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

export const IS_MOCK = API_URL.length === 0;

// Base pública do imgproxy para montar URLs de capa a partir da storage key
// (mesma convenção do web, NEXT_PUBLIC_IMGPROXY_URL).
export const IMGPROXY_URL = (process.env.EXPO_PUBLIC_IMGPROXY_URL ?? '').replace(/\/+$/, '');
