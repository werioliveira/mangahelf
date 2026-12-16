import { API_URL, IMGPROXY_URL } from './config';

// Resolve a melhor URL de capa: prefere reconstruir da storage_key (a
// cover_url vinda do servidor pode trazer localhost embutido, inválido no
// aparelho). Se só houver a URL pronta, extrai a chave S3 dela e reconstrói.
export function resolveCoverUrl(
  absoluteUrl: string | null | undefined,
  storageKey: string | null | undefined,
): string {
  if (storageKey) {
    return coverUrl(storageKey);
  }
  if (!absoluteUrl) {
    return '';
  }
  const marker = '/insecure/plain/s3://mangashelf/';
  const at = absoluteUrl.indexOf(marker);
  if (at >= 0) {
    return coverUrl(absoluteUrl.slice(at + marker.length));
  }
  return absoluteUrl;
}

// Monta a URL da capa a partir da storage key, espelhando o helper coverUrl
// do web (apps/web/lib/imgproxy.ts): {imgproxy}/insecure/plain/s3://mangashelf/<key>.
// Sem imgproxy configurado, tenta o host do servidor na porta 8081 (compose dev).
export function coverUrl(storageKey: string | null | undefined): string {
  if (!storageKey) {
    return '';
  }
  if (/^https?:\/\//i.test(storageKey)) {
    return storageKey;
  }
  let base = IMGPROXY_URL;
  if (!base) {
    const server = API_URL;
    if (server) {
      try {
        const parsed = new URL(server);
        base = `${parsed.protocol}//${parsed.hostname}:8081`;
      } catch {
        base = '';
      }
    }
  }
  if (!base) {
    return '';
  }
  return `${base.replace(/\/+$/, '')}/insecure/plain/s3://mangashelf/${storageKey}`;
}

// Resolve a URL de uma página do capítulo. URLs assinadas do imgproxy são
// opacas e ficam como estão. As URLs do proxy `/api/pages` podem vir relativas
// ou com `localhost` embutido (default do backend em dev): nesses casos troca
// só a origem pela URL da API definida no build, preservando path e query.
// `/api/pages` é público, então leitor e downloads não precisam de Bearer aqui.
export function resolvePageUrl(
  absoluteUrl: string | null | undefined,
  storageKey: string | null | undefined,
): string {
  if (!API_URL) {
    return absoluteUrl ?? '';
  }
  if (absoluteUrl?.includes('/insecure/plain/s3://')) {
    return absoluteUrl;
  }
  const raw = absoluteUrl ?? '';
  if (raw.includes('/api/pages')) {
    try {
      const parsed = new URL(raw, API_URL);
      const isAbsolute = /^https?:\/\//i.test(raw);
      const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
      if (!isAbsolute || isLocalHost) {
        return `${API_URL}${parsed.pathname}${parsed.search}`;
      }
      return raw;
    } catch {
      return raw;
    }
  }
  if (raw) {
    return raw;
  }
  if (storageKey) {
    return `${API_URL}/api/pages?key=${encodeURIComponent(storageKey)}&variant=full`;
  }
  return '';
}
