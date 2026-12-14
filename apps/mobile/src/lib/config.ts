// URL da instância definida no build pelo desenvolvedor (um build por site/CMS).
// Em desenvolvimento via Expo, vem de EXPO_PUBLIC_API_URL (.env local, não commitado).
// Em builds EAS, vem das variáveis de ambiente do perfil. O usuário final não
// escolhe servidor dentro do app. Sem a variável, o app roda em modo demonstração (mock).
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

export const IS_MOCK = API_URL.length === 0;

// Base pública do imgproxy para montar URLs de capa a partir da storage key
// (mesma convenção do web, NEXT_PUBLIC_IMGPROXY_URL). Também definida no build;
// sem ela, deriva do host da API na porta 8081 (compose de desenvolvimento).
export const IMGPROXY_URL = (process.env.EXPO_PUBLIC_IMGPROXY_URL ?? '').replace(/\/+$/, '');
