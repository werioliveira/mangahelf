import { useLibraryStore } from './store';

// Modo API quando há servidor configurado (tela de servidor ou
// EXPO_PUBLIC_API_URL inicializa serverUrl na store). Sem servidor, mock.
export function useApiMode(): boolean {
  const serverUrl = useLibraryStore((state) => state.serverUrl);
  return Boolean(serverUrl);
}
