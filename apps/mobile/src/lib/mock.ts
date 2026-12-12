// Dados mock da fase inicial. Os tipos espelham os contratos da API
// (docs/api-spec.yaml) para a troca pelo cliente real ser direta depois.

export type Access = 'public' | 'vip_only' | 'early_access';
export type SeriesStatus = 'ongoing' | 'completed';
export type SeriesType = 'manga' | 'manhwa' | 'manhua' | 'other';

export interface MockSeries {
  id: string;
  slug: string;
  title: string;
  author: string;
  status: SeriesStatus;
  type: SeriesType;
  genres: string[];
  synopsis: string;
  coverUrl: string;
  coverStorageKey?: string;
  access: Access;
  rating: number;
  chapterCount: number;
  updatedAt: string;
}

export interface MockChapter {
  id: string;
  seriesSlug: string;
  number: number;
  title: string;
  pageCount: number;
  access: Access;
  isNew: boolean;
  publishedAt: string;
}

export interface MockPage {
  number: number;
  url: string;
  width: number;
  height: number;
}

export interface ContinueReadingItem {
  slug: string;
  chapter: number;
  page: number;
  pageCount: number;
}

export const PAGE_WIDTH = 900;
export const PAGE_HEIGHT = 1300;

const cover = (seed: string): string => `https://picsum.photos/seed/${seed}/600/800`;

export const MOCK_SERIES: MockSeries[] = [
  {
    id: 's1',
    slug: 'cronicas-do-abismo',
    title: 'Crônicas do Abismo',
    author: 'Renata Vasques',
    status: 'ongoing',
    type: 'manga',
    genres: ['Aventura', 'Fantasia', 'Ação'],
    synopsis:
      'Um cartógrafo descobre um mapa que muda sempre que ele dorme. Para encontrar a irmã desaparecida, ele precisa descer camadas cada vez mais profundas de um mundo que nunca aparece duas vezes igual.',
    coverUrl: cover('cronicas-do-abismo'),
    access: 'public',
    rating: 4.8,
    chapterCount: 42,
    updatedAt: '2026-12-10T18:30:00.000Z',
  },
  {
    id: 's2',
    slug: 'jardim-de-vidro',
    title: 'Jardim de Vidro',
    author: 'Marina Duarte',
    status: 'ongoing',
    type: 'manga',
    genres: ['Romance', 'Drama'],
    synopsis:
      'Uma restauradora de vitrais herda uma estufa onde as flores só florescem à noite. Entre um museu falido e um vizinho misterioso, ela tenta salvar o único jardim que sua avó conseguiu manter vivo.',
    coverUrl: cover('jardim-de-vidro'),
    access: 'early_access',
    rating: 4.7,
    chapterCount: 28,
    updatedAt: '2026-12-11T09:15:00.000Z',
  },
  {
    id: 's3',
    slug: 'neon-ronin',
    title: 'Neon Ronin',
    author: 'Kenji Sato',
    status: 'ongoing',
    type: 'manhwa',
    genres: ['Ação', 'Ficção Científica'],
    synopsis:
      'Em uma Neo-Kyoto de 2188, um ex-samurai corporativo troca a katana por implantes ilegais e vira o único guarda-costas que aceita missões fora da rede. Cada cliente novo esconde um passado que ele preferia esquecer.',
    coverUrl: cover('neon-ronin'),
    access: 'public',
    rating: 4.6,
    chapterCount: 35,
    updatedAt: '2026-12-09T22:00:00.000Z',
  },
  {
    id: 's4',
    slug: 'cafe-das-estrelas',
    title: 'Café das Estrelas',
    author: 'Clara Nogueira',
    status: 'ongoing',
    type: 'manga',
    genres: ['Slice of Life', 'Comédia'],
    synopsis:
      'Um café minúsculo no último andar de um prédio esquecido serve clientes que só aparecem quando estão tristes. Entre brigadeiros e conselhos improvisados, a jovem dona tenta pagar o aluguel sem perder a magia do lugar.',
    coverUrl: cover('cafe-das-estrelas'),
    access: 'public',
    rating: 4.5,
    chapterCount: 18,
    updatedAt: '2026-12-08T14:40:00.000Z',
  },
  {
    id: 's5',
    slug: 'o-ultimo-farol',
    title: 'O Último Farol',
    author: 'Tomás Ribeiro',
    status: 'completed',
    type: 'manga',
    genres: ['Mistério', 'Drama', 'Sobrenatural'],
    synopsis:
      'O farol da ilha de Santa Aurora nunca falha — mas três navios sumiram mesmo com a luz acesa. Um jornalista investiga a torre e descobre que alguns faróis são feitos para guiar coisas que não deveriam voltar.',
    coverUrl: cover('o-ultimo-farol'),
    access: 'public',
    rating: 4.9,
    chapterCount: 24,
    updatedAt: '2026-11-02T20:00:00.000Z',
  },
  {
    id: 's6',
    slug: 'punho-de-aco',
    title: 'Punho de Aço',
    author: 'Dae Jung-ho',
    status: 'ongoing',
    type: 'manhwa',
    genres: ['Ação', 'Artes Marciais'],
    synopsis:
      'Um lutador de bairro herda o dojo do avô e um cinturão que ninguém respeita mais. Para reconquistar o respeito da cidade, ele precisa vencer o circuito underground sem deixar o passado falar mais alto.',
    coverUrl: cover('punho-de-aco'),
    access: 'vip_only',
    rating: 4.4,
    chapterCount: 57,
    updatedAt: '2026-12-10T08:05:00.000Z',
  },
  {
    id: 's7',
    slug: 'academia-arcana',
    title: 'Academia Arcana',
    author: 'Yuki Tanaka',
    status: 'ongoing',
    type: 'manga',
    genres: ['Fantasia', 'Comédia', 'Aventura'],
    synopsis:
      'Ela entrou na academia de magia sem saber lançar um feitiço sequer. Agora precisa sobreviver ao diretor mais exigente do reino, a um dragão aposentado que dá aulas de história e às provas impossíveis do primeiro ano.',
    coverUrl: cover('academia-arcana'),
    access: 'public',
    rating: 4.3,
    chapterCount: 31,
    updatedAt: '2026-12-07T19:25:00.000Z',
  },
  {
    id: 's8',
    slug: 'sussurros-do-mar',
    title: 'Sussurros do Mar Profundo',
    author: 'Inês Almeida',
    status: 'ongoing',
    type: 'manhua',
    genres: ['Drama', 'Sobrenatural'],
    synopsis:
      'Uma mergulhadora de resgate começa a ouvir vozes vindas de um naufrágio que não consta em nenhum mapa. Cada mergulho traz uma memória que não é dela — e uma verdade sobre a própria família.',
    coverUrl: cover('sussurros-do-mar'),
    access: 'public',
    rating: 4.6,
    chapterCount: 22,
    updatedAt: '2026-12-06T11:50:00.000Z',
  },
  {
    id: 's9',
    slug: 'relogio-quebrado',
    title: 'O Relógio Quebrado',
    author: 'Felipe Moraes',
    status: 'completed',
    type: 'manga',
    genres: ['Mistério', 'Ficção Científica'],
    synopsis:
      'Todo dia às 3h33, o relógio da praça volta exatamente um minuto. Um relojoeiro aposentado percebe que é o único que lembra dos minutos repetidos — e de quem tentou usá-los para apagar um crime.',
    coverUrl: cover('relogio-quebrado'),
    access: 'public',
    rating: 4.2,
    chapterCount: 16,
    updatedAt: '2026-10-19T16:00:00.000Z',
  },
  {
    id: 's10',
    slug: 'lamina-de-cinzas',
    title: 'Lâmina de Cinzas',
    author: 'Hana Yoshida',
    status: 'ongoing',
    type: 'manga',
    genres: ['Ação', 'Fantasia', 'Drama'],
    synopsis:
      'Uma ferreira que só trabalha com metal de vulcão recebe a encomenda impossível: uma espada capaz de cortar a própria fumaça. O comprador é um shogun que ninguém viu envelhecer em cinquenta anos.',
    coverUrl: cover('lamina-de-cinzas'),
    access: 'early_access',
    rating: 4.7,
    chapterCount: 39,
    updatedAt: '2026-12-11T12:00:00.000Z',
  },
  {
    id: 's11',
    slug: 'titas-de-ferro',
    title: 'Titãs de Ferro',
    author: 'Marcus Vale',
    status: 'ongoing',
    type: 'manhwa',
    genres: ['Ficção Científica', 'Ação'],
    synopsis:
      'Pilotos de mechas gigantes patrulham uma muralha que protege a última cidade humana. Quando um titã inimigo começa a falar pelo rádio, a tripulação mais jovem descobre que a guerra talvez tenha um terceiro lado.',
    coverUrl: cover('titas-de-ferro'),
    access: 'public',
    rating: 4.1,
    chapterCount: 44,
    updatedAt: '2026-12-05T21:35:00.000Z',
  },
  {
    id: 's12',
    slug: 'herdeira-do-inverno',
    title: 'Herdeira do Inverno',
    author: 'Sora Lim',
    status: 'ongoing',
    type: 'manhwa',
    genres: ['Romance', 'Fantasia'],
    synopsis:
      'A herdeira de um ducado congelado precisa se casar antes do próximo degelo para manter as terras da família. O noivo escolhido escreve cartas perfeitas demais — e ela nunca o viu sorrir.',
    coverUrl: cover('herdeira-do-inverno'),
    access: 'vip_only',
    rating: 4.5,
    chapterCount: 26,
    updatedAt: '2026-12-09T07:45:00.000Z',
  },
];

const CHAPTER_TITLES = [
  'Um novo começo',
  'Ecos do passado',
  'A leitura do mapa',
  'Sinais de fumaça',
  'O visitante',
  'Promessas quebradas',
  'Maré baixa',
  'O peso da decisão',
  'Segredos à meia-noite',
  'Cicatrizes antigas',
  'A virada',
  'Terreno desconhecido',
  'Ponto de virada',
  'O preço da verdade',
  'Fragmentos',
  'Tempestade à vista',
];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) % 9973;
  }
  return hash;
}

export function pageCountFor(slug: string, chapterNumber: number): number {
  return 16 + (hashString(`${slug}:${chapterNumber}`) % 22);
}

const LATEST_ANCHOR = Date.UTC(2026, 11, 10, 18, 0, 0);
const DAY_MS = 86_400_000;

function chapterAccess(series: MockSeries, number: number): Access {
  if (series.access === 'vip_only') return 'vip_only';
  if (series.access === 'early_access' && number === series.chapterCount) return 'early_access';
  return 'public';
}

export function chaptersOf(series: MockSeries): MockChapter[] {
  const chapters: MockChapter[] = [];
  for (let number = series.chapterCount; number >= 1; number -= 1) {
    const publishedAt = new Date(LATEST_ANCHOR - (series.chapterCount - number) * 6 * DAY_MS);
    chapters.push({
      id: `${series.slug}-${number}`,
      seriesSlug: series.slug,
      number,
      title: CHAPTER_TITLES[(number - 1) % CHAPTER_TITLES.length],
      pageCount: pageCountFor(series.slug, number),
      access: chapterAccess(series, number),
      isNew: number === series.chapterCount,
      publishedAt: publishedAt.toISOString(),
    });
  }
  return chapters;
}

export function chapterOf(series: MockSeries, number: number): MockChapter | undefined {
  return chaptersOf(series).find((chapter) => chapter.number === number);
}

export function pagesOf(seriesSlug: string, chapterNumber: number, pageCount: number): MockPage[] {
  return Array.from({ length: pageCount }, (_, index) => ({
    number: index + 1,
    url: `https://picsum.photos/seed/${seriesSlug}-c${chapterNumber}-p${index + 1}/${PAGE_WIDTH}/${PAGE_HEIGHT}`,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
  }));
}

export function seriesBySlug(slug: string): MockSeries | undefined {
  return MOCK_SERIES.find((series) => series.slug === slug);
}

export function latestSeries(limit = 10): MockSeries[] {
  return [...MOCK_SERIES].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
}

export function rankingSeries(limit = 10): MockSeries[] {
  return [...MOCK_SERIES].sort((a, b) => b.rating - a.rating).slice(0, limit);
}

export const CONTINUE_READING: ContinueReadingItem[] = [
  { slug: 'cronicas-do-abismo', chapter: 41, page: 12, pageCount: 24 },
  { slug: 'neon-ronin', chapter: 33, page: 5, pageCount: 19 },
  { slug: 'jardim-de-vidro', chapter: 26, page: 21, pageCount: 27 },
];

export interface MockNotification {
  id: string;
  slug: string;
  seriesTitle: string;
  coverUrl: string;
  chapterNumber: number;
  chapterTitle: string;
  publishedAt: string;
}

export function mockNotificationsFor(slugs: string[]): MockNotification[] {
  const items: MockNotification[] = [];
  for (const slug of slugs) {
    const series = seriesBySlug(slug);
    if (!series) {
      continue;
    }
    const latest = chaptersOf(series)[0];
    if (latest) {
      items.push({
        id: `${slug}:${latest.number}`,
        slug,
        seriesTitle: series.title,
        coverUrl: series.coverUrl,
        chapterNumber: latest.number,
        chapterTitle: latest.title,
        publishedAt: latest.publishedAt,
      });
    }
  }
  return items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export interface SeriesUpdate {
  series: MockSeries;
  chapters: MockChapter[];
}

export function recentUpdates(limit = 12): SeriesUpdate[] {
  return MOCK_SERIES.map((series) => ({
    series,
    chapters: chaptersOf(series).slice(0, 3),
  }))
    .sort((a, b) => {
      const latestA = a.chapters[0]?.publishedAt ?? a.series.updatedAt;
      const latestB = b.chapters[0]?.publishedAt ?? b.series.updatedAt;
      return latestB.localeCompare(latestA);
    })
    .slice(0, limit);
}
