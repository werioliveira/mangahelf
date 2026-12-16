import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  PixelRatio,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAGE_HEIGHT, PAGE_WIDTH, type Chapter, type ChapterPage } from '@/lib/types';
import { chapterKey, useLibraryStore, type ReaderMode, type ScaleType } from '@/lib/store';
import { localPageUri } from '@/lib/downloads';
import {
  fetchChapterPages,
  fetchChapters,
  fetchSeriesBySlug,
  putReadingProgress,
} from '@/lib/api/services';
import { colors, spacing } from '@/lib/theme';

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

// ---------------------------------------------------------------------------
// Modos de leitura e escala (equivalentes ao Mihon); tipos e preferência
// padrão vivem no store (persistidos entre sessões).
// ---------------------------------------------------------------------------
type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Item da lista contínua: página com o capítulo a que pertence (capítulos
// seguintes são anexados como segmentos, sem trocar de tela — como no Mihon),
// ou a divisória entre um capítulo e o próximo.
interface ReaderPageItem extends ChapterPage {
  kind: 'page';
  chapterNumber: number;
}

interface ChapterDividerItem {
  kind: 'divider';
  currentChapterNumber: number;
  nextChapterNumber: number;
  currentTitle?: string;
  nextTitle?: string;
}

type ReaderItem = ReaderPageItem | ChapterDividerItem;

const WEBTOON_DIVIDER_HEIGHT = 148;

interface ChapterSegment {
  chapterNumber: number;
  chapterId: string;
  pageCount: number;
  pages: ChapterPage[];
}

const READER_MODES: { id: ReaderMode; label: string; shortLabel: string; icon: IconName }[] = [
  { id: 'webtoon', label: 'Webtoon (rolagem contínua)', shortLabel: 'Webtoon', icon: 'reorder-four-outline' },
  { id: 'ltr', label: 'Esquerda para direita', shortLabel: 'LTR', icon: 'chevron-forward-outline' },
  { id: 'rtl', label: 'Direita para esquerda', shortLabel: 'RTL', icon: 'chevron-back-outline' },
];

const SCALE_TYPES: { id: ScaleType; label: string }[] = [
  { id: 'fit', label: 'Ajustar à tela' },
  { id: 'stretch', label: 'Esticar' },
  { id: 'width', label: 'Ajustar à largura' },
  { id: 'height', label: 'Ajustar à altura' },
  { id: 'original', label: 'Tamanho original' },
  { id: 'smart', label: 'Ajuste inteligente' },
];

// Modos paginados: cada item ocupa a tela, então 50% do item visível basta.
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 50 };
// Webtoon: páginas costumam ser mais altas que a tela, então 50% DO ITEM nunca
// é atingido. Usamos cobertura da tela (10% da viewport coberta pelo item).
const WEBTOON_VIEWABILITY = { viewAreaCoveragePercentThreshold: 10 };

const PREFETCH_AHEAD = 2;
const APPEND_LOOKAHEAD = 3; // anexa o próximo capítulo ao chegar a esta distância do fim
const WEBTOON_PREFETCH_AHEAD = 6;
const WEBTOON_DRAW_DISTANCE = 2500; // reduza (~1500) se o aparelho sofrer com memória
const EDGE_VELOCITY = 0.25; // velocidade mínima do gesto para passar de página
const EDGE_OVERSCROLL = 50; // iOS: puxar além da borda também passa de página

// Tamanho natural das páginas já carregadas. Sobrevive à reciclagem das
// células do FlashList, evitando "pulos" de altura ao rolar de volta.
const naturalSizeCache = new Map<string, { width: number; height: number }>();

function scaledHeightFor(page: ChapterPage, screenWidth: number, fallback: number): number {
  return page.width > 0 && page.height > 0
    ? Math.round((screenWidth * page.height) / page.width)
    : fallback;
}

// Calcula o tamanho exibido da imagem para cada tipo de escala.
function computeSize(
  nw: number,
  nh: number,
  viewW: number,
  viewH: number,
  scale: ScaleType,
): { w: number; h: number } {
  let resolved = scale;
  if (scale === 'smart') {
    // Páginas mais "altas" que a tela (tiras longas) -> largura; senão -> tela.
    resolved = nh / nw > viewH / viewW ? 'width' : 'fit';
  }
  let s: number;
  switch (resolved) {
    case 'stretch':
      return { w: viewW, h: viewH };
    case 'width':
      s = viewW / nw;
      break;
    case 'height':
      s = viewH / nh;
      break;
    case 'original':
      s = 1 / PixelRatio.get();
      break;
    default:
      s = Math.min(viewW / nw, viewH / nh);
  }
  return { w: Math.round(nw * s), h: Math.round(nh * s) };
}

// ---------------------------------------------------------------------------
// Passagem de página na borda (como o Mihon): quando o gesto começa na borda
// do conteúdo e continua para fora, troca de página. Funciona em iOS e Android.
// ---------------------------------------------------------------------------
function useEdgeHandoff(axis: 'x' | 'y', onEdge: (direction: -1 | 1) => void) {
  const startRef = useRef<{ atStart: boolean; atEnd: boolean }>({ atStart: false, atEnd: false });

  const metrics = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const offset = axis === 'x' ? contentOffset.x : contentOffset.y;
    const max = Math.max(
      0,
      (axis === 'x' ? contentSize.width : contentSize.height) -
        (axis === 'x' ? layoutMeasurement.width : layoutMeasurement.height),
    );
    return { offset, max };
  };

  const onScrollBeginDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { offset, max } = metrics(e);
      startRef.current = { atStart: offset <= 1, atEnd: offset >= max - 1 };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [axis],
  );

  const onScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { offset, max } = metrics(e);
      const v = (axis === 'x' ? e.nativeEvent.velocity?.x : e.nativeEvent.velocity?.y) ?? 0;
      const { atStart, atEnd } = startRef.current;
      if (atStart && offset <= 1 && (v < -EDGE_VELOCITY || offset < -EDGE_OVERSCROLL)) {
        onEdge(-1);
      } else if (atEnd && offset >= max - 1 && (v > EDGE_VELOCITY || offset > max + EDGE_OVERSCROLL)) {
        onEdge(1);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [axis, onEdge],
  );

  return { onScrollBeginDrag, onScrollEndDrag };
}

// ---------------------------------------------------------------------------
// Modo webtoon: largura cheia, altura pela proporção real do bitmap.
// ---------------------------------------------------------------------------
function WebtoonPage({
  page,
  screenWidth,
  fallbackHeight,
  cacheKey,
}: {
  page: ChapterPage;
  screenWidth: number;
  fallbackHeight: number;
  cacheKey: string;
}) {
  const [natural, setNatural] = useState<{ key: string; width: number; height: number } | null>(
    null,
  );
  const own =
    natural && natural.key === cacheKey ? natural : (naturalSizeCache.get(cacheKey) ?? null);
  const height = own
    ? Math.round((screenWidth * own.height) / own.width)
    : scaledHeightFor(page, screenWidth, fallbackHeight);
  return (
    <Image
      source={{ uri: page.url }}
      style={{ width: screenWidth, height }}
      contentFit="fill"
      cachePolicy="memory-disk"
      recyclingKey={cacheKey}
      onLoad={(event) => {
        const { width, height: naturalHeight } = event.source;
        if (width > 0 && naturalHeight > 0) {
          const known = naturalSizeCache.get(cacheKey);
          if (known?.width === width && known.height === naturalHeight) {
            return;
          }
          naturalSizeCache.set(cacheKey, { width, height: naturalHeight });
          setNatural({ key: cacheKey, width, height: naturalHeight });
        }
      }}
      accessible={false}
    />
  );
}

// ---------------------------------------------------------------------------
// Imagem com escala configurável. Se ficar mais larga que a tela (altura /
// original), ganha rolagem horizontal própria, com passagem de página na borda.
// ---------------------------------------------------------------------------
function ScaledImage({
  page,
  viewW,
  viewH,
  scale,
  cacheKey,
  rtl,
  onHorizontalEdge,
}: {
  page: ChapterPage;
  viewW: number;
  viewH: number;
  scale: ScaleType;
  cacheKey: string;
  rtl?: boolean;
  onHorizontalEdge?: (direction: -1 | 1) => void;
}) {
  const [natural, setNatural] = useState<{ key: string; width: number; height: number } | null>(
    null,
  );
  const own = natural && natural.key === cacheKey ? natural : null;
  const nw = own?.width ?? (page.width > 0 ? page.width : PAGE_WIDTH);
  const nh = own?.height ?? (page.height > 0 ? page.height : PAGE_HEIGHT);
  const size = computeSize(nw, nh, viewW, viewH, scale);

  const noopEdge = useCallback(() => {}, []);
  const edge = useEdgeHandoff('x', onHorizontalEdge ?? noopEdge);
  const hScrollRef = useRef<ScrollViewInstance>(null);

  const image = (
    <Image
      source={{ uri: page.url }}
      style={{ width: size.w, height: size.h }}
      contentFit="fill"
      cachePolicy="disk"
      recyclingKey={cacheKey}
      onLoad={(event) => {
        const { width, height } = event.source;
        if (width > 0 && height > 0) {
          setNatural((prev) =>
            prev?.key === cacheKey && prev.width === width && prev.height === height
              ? prev
              : { key: cacheKey, width, height },
          );
        }
      }}
      accessible={false}
    />
  );

  if (size.w <= viewW + 1) {
    return <View style={{ width: viewW, alignItems: 'center' }}>{image}</View>;
  }

  return (
    <ScrollView
      ref={hScrollRef}
      horizontal
      nestedScrollEnabled
      showsHorizontalScrollIndicator={false}
      style={{ width: viewW, height: size.h, flexGrow: 0 }}
      onContentSizeChange={(contentW) => {
        // RTL: começa pela direita da página (lado de onde se lê).
        if (rtl) {
          hScrollRef.current?.scrollTo({ x: Math.max(0, contentW - viewW), animated: false });
        }
      }}
      onScrollBeginDrag={onHorizontalEdge ? edge.onScrollBeginDrag : undefined}
      onScrollEndDrag={onHorizontalEdge ? edge.onScrollEndDrag : undefined}
    >
      {image}
    </ScrollView>
  );
}

// Página dos modos horizontais: rolagem vertical própria dentro da página.
function HorizontalModePage({
  page,
  viewW,
  viewH,
  scale,
  cacheKey,
  rtl,
  onEdge,
}: {
  page: ChapterPage;
  viewW: number;
  viewH: number;
  scale: ScaleType;
  cacheKey: string;
  rtl: boolean;
  onEdge: (direction: -1 | 1) => void;
}) {
  return (
    <ScrollView
      style={{ width: viewW, height: viewH }}
      contentContainerStyle={{ minHeight: viewH, justifyContent: 'center' }}
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
    >
      <ScaledImage
        page={page}
        viewW={viewW}
        viewH={viewH}
        scale={scale}
        cacheKey={cacheKey}
        rtl={rtl}
        onHorizontalEdge={onEdge}
      />
    </ScrollView>
  );
}

// Divisória entre capítulos: indica o capítulo que terminou e o próximo.
function ChapterDivider({
  currentChapterNumber,
  currentTitle,
  nextChapterNumber,
  nextTitle,
}: ChapterDividerItem) {
  return (
    <View style={styles.dividerWrap}>
      <Text style={styles.dividerCurrent} numberOfLines={1}>
        Cap. {currentChapterNumber}
        {currentTitle ? ` — ${currentTitle}` : ''} concluído
      </Text>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerEyebrow}>PRÓXIMO CAPÍTULO</Text>
      <Text style={styles.dividerNext} numberOfLines={2}>
        Cap. {nextChapterNumber}
        {nextTitle ? ` — ${nextTitle}` : ''}
      </Text>
    </View>
  );
}

export default function ReaderScreen() {
  const params = useLocalSearchParams<{ slug: string; number: string; page?: string }>();
  const slug = firstParam(params.slug);
  const chapterNumber = Number.parseInt(firstParam(params.number), 10) || 1;
  const initialPage = Number.parseInt(firstParam(params.page), 10) || 1;

  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [extraSegments, setExtraSegments] = useState<ChapterSegment[]>([]);
  const [currentLoc, setCurrentLoc] = useState({ chapter: chapterNumber, page: initialPage });
  // Capítulo novo (deep link): volta ao capítulo/página iniciais e descarta
  // os segmentos anexados do capítulo anterior.
  const [pageChapter, setPageChapter] = useState(chapterNumber);
  if (pageChapter !== chapterNumber) {
    setPageChapter(chapterNumber);
    setCurrentLoc({ chapter: chapterNumber, page: initialPage });
    setExtraSegments([]);
  }
  const currentLocRef = useRef(currentLoc);
  useEffect(() => {
    currentLocRef.current = currentLoc;
  }, [currentLoc]);

  // Modo/escala são a preferência padrão persistida: o menu do leitor só
  // troca o valor no store, então todo capítulo aberto já nasce nesse padrão.
  const mode = useLibraryStore((state) => state.readerMode);
  const scale = useLibraryStore((state) => state.readerScale);
  const setMode = useLibraryStore((state) => state.setReaderMode);
  const setScale = useLibraryStore((state) => state.setReaderScale);
  const [menuOpen, setMenuOpen] = useState(false);
  const [topBarHeight, setTopBarHeight] = useState(0);
  const [listSize, setListSize] = useState({ width: 0, height: 0 });
  const pagedListRef = useRef<FlatList<ReaderItem>>(null);

  const setProgress = useLibraryStore((state) => state.setProgress);
  const markRead = useLibraryStore((state) => state.markRead);
  const downloads = useLibraryStore((state) => state.downloads);
  const user = useLibraryStore((state) => state.user);

  const downloadMeta = downloads[chapterKey(slug, chapterNumber)];

  const [apiStateRaw, setApiState] = useState<{
    chapterNumber: number;
    title: string;
    seriesId: string;
    chapterId: string;
    chapters: Chapter[];
    pages: ChapterPage[];
  } | null>(null);
  const [settledChapter, setSettledChapter] = useState<number | null>(null);
  const [fetchedTitle, setFetchedTitle] = useState<string | null>(null);
  const [offlineChapters, setOfflineChapters] = useState<Chapter[]>([]);
  const [offlineSeriesId, setOfflineSeriesId] = useState<string | null>(null);
  // Estado da API só vale para o capítulo dele: trocar de capítulo (ex.:
  // próximo no fim) não pisca as páginas do anterior enquanto carrega.
  const apiState = apiStateRaw && apiStateRaw.chapterNumber === chapterNumber ? apiStateRaw : null;
  const apiDone = Boolean(downloadMeta) || apiState !== null || settledChapter === chapterNumber;

  useEffect(() => {
    if (!downloadMeta || downloadMeta.seriesTitle || fetchedTitle) {
      return;
    }
    let cancelled = false;
    fetchSeriesBySlug(slug)
      .then((loaded) => {
        if (!cancelled) {
          setFetchedTitle(loaded.title);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [downloadMeta, fetchedTitle, slug]);

  // Capítulo baixado: busca a lista de capítulos só para achar o próximo no fim.
  useEffect(() => {
    if (!downloadMeta) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const loadedSeries = await fetchSeriesBySlug(slug);
        const loadedChapters = await fetchChapters(loadedSeries.id, loadedSeries.slug);
        if (!cancelled) {
          setOfflineChapters(loadedChapters);
          setOfflineSeriesId(loadedSeries.id);
        }
      } catch {
        // Offline/sem API: sem card de próximo capítulo, leitura segue normal.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [downloadMeta, slug]);

  useEffect(() => {
    if (downloadMeta) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const loadedSeries = await fetchSeriesBySlug(slug);
        const loadedChapters = await fetchChapters(loadedSeries.id, loadedSeries.slug);
        const loadedChapter = loadedChapters.find((c) => c.number === chapterNumber);
        if (!loadedChapter || cancelled) {
          return;
        }
        const loadedPages = await fetchChapterPages(loadedChapter.id, {
          w: 1080,
          format: 'webp',
        });
        if (!cancelled) {
          setApiState({
            chapterNumber,
            title: loadedSeries.title,
            seriesId: loadedSeries.id,
            chapterId: loadedChapter.id,
            chapters: loadedChapters,
            pages: loadedPages,
          });
        }
      } catch {
        // Sem rede/API: cai no estado não encontrado (ou offline se baixado).
      } finally {
        if (!cancelled) {
          setSettledChapter(chapterNumber);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, chapterNumber, downloadMeta]);

  const seriesTitle = apiState?.title ?? downloadMeta?.seriesTitle ?? fetchedTitle ?? slug;
  const hasChapter = Boolean(apiState || downloadMeta);

  const pages = useMemo<ChapterPage[]>(() => {
    if (downloadMeta) {
      return Array.from({ length: downloadMeta.pageCount }, (_, i) => ({
        number: i + 1,
        url: localPageUri(slug, chapterNumber, i + 1),
        width: PAGE_WIDTH,
        height: PAGE_HEIGHT,
      }));
    }
    return apiState?.pages ?? [];
  }, [apiState, chapterNumber, downloadMeta, slug]);

  // Lista contínua entre capítulos (como no Mihon): o capítulo aberto é o
  // primeiro segmento; os seguintes são anexados ao rolar até o fim.
  const chaptersList = apiState?.chapters ?? offlineChapters;
  const initialChapterId =
    apiState?.chapterId ?? chaptersList.find((c) => c.number === chapterNumber)?.id ?? '';
  const segments = useMemo<ChapterSegment[]>(
    () => [
      { chapterNumber, chapterId: initialChapterId, pageCount: pages.length, pages },
      ...extraSegments,
    ],
    [chapterNumber, initialChapterId, pages, extraSegments],
  );
  const titleForChapter = useCallback(
    (num: number) => chaptersList.find((c) => c.number === num)?.title || undefined,
    [chaptersList],
  );
  const items = useMemo<ReaderItem[]>(
    () =>
      segments.flatMap((seg, segIdx): ReaderItem[] => {
        const pageItems: ReaderItem[] = seg.pages.map((p) => ({
          kind: 'page',
          ...p,
          chapterNumber: seg.chapterNumber,
        }));
        const nextSeg = segments[segIdx + 1];
        if (!nextSeg) {
          return pageItems;
        }
        return [
          ...pageItems,
          {
            kind: 'divider',
            currentChapterNumber: seg.chapterNumber,
            nextChapterNumber: nextSeg.chapterNumber,
            currentTitle: titleForChapter(seg.chapterNumber),
            nextTitle: titleForChapter(nextSeg.chapterNumber),
          },
        ];
      }),
    [segments, titleForChapter],
  );
  // RTL: páginas de cada capítulo na ordem inversa (capítulos seguem em ordem);
  // a divisória continua após as páginas do capítulo na ordem de exibição.
  const displayItems = useMemo<ReaderItem[]>(
    () =>
      mode === 'rtl'
        ? segments.flatMap((seg, segIdx): ReaderItem[] => {
            const pageItems: ReaderItem[] = [...seg.pages].reverse().map((p) => ({
              kind: 'page',
              ...p,
              chapterNumber: seg.chapterNumber,
            }));
            const nextSeg = segments[segIdx + 1];
            if (!nextSeg) {
              return pageItems;
            }
            return [
              ...pageItems,
              {
                kind: 'divider',
                currentChapterNumber: seg.chapterNumber,
                nextChapterNumber: nextSeg.chapterNumber,
                currentTitle: titleForChapter(seg.chapterNumber),
                nextTitle: titleForChapter(nextSeg.chapterNumber),
              },
            ];
          })
        : items,
    [mode, segments, items, titleForChapter],
  );

  const segmentsRef = useRef(segments);
  const itemsRef = useRef(items);
  const itemsLengthRef = useRef(items.length);
  const chaptersListRef = useRef(chaptersList);
  useEffect(() => {
    segmentsRef.current = segments;
    itemsRef.current = items;
    itemsLengthRef.current = items.length;
    chaptersListRef.current = chaptersList;
  }, [segments, items, chaptersList]);

  const segmentPageCount = useCallback(
    (num: number) =>
      segments.find((s) => s.chapterNumber === num)?.pageCount ??
      (num === chapterNumber ? pages.length : 0),
    [segments, chapterNumber, pages.length],
  );

  const pageHeight = Math.round((screenWidth * PAGE_HEIGHT) / PAGE_WIDTH);

  // Só vale na montagem da lista (a troca de modo remonta via `key`).
  const initialIndex = useMemo(() => {
    const seq = mode === 'webtoon' ? items : displayItems;
    const idx = seq.findIndex(
      (i) =>
        i.kind === 'page' && i.chapterNumber === currentLoc.chapter && i.number === currentLoc.page,
    );
    return idx >= 0 ? idx : 0;
  }, [mode, items, displayItems, currentLoc]);

  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (progressTimer.current) {
        clearTimeout(progressTimer.current);
      }
    };
  }, []);

  // Indicador de progresso (barra inferior): fração 0..1 dirigida por
  // Animated.Value para não re-renderizar o leitor durante a rolagem.
  const [progressAnim] = useState(() => new Animated.Value(0));

  // Webtoon: fração da rolagem DENTRO do capítulo atual — zera ao entrar no
  // próximo segmento e incrementa até o fim dele. Alturas estimadas pelas
  // proporções conhecidas (mesma conta do WebtoonPage).
  const handleWebtoonScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const loc = currentLocRef.current;
      const heightOf = (item: ReaderItem) => {
        if (item.kind === 'divider') {
          return WEBTOON_DIVIDER_HEIGHT;
        }
        const cached = naturalSizeCache.get(`${slug}-${item.chapterNumber}-${item.number}`);
        return cached
          ? Math.round((screenWidth * cached.height) / cached.width)
          : scaledHeightFor(item, screenWidth, pageHeight);
      };
      let segStart = 0;
      let segHeight = 0;
      let found = false;
      for (const item of itemsRef.current) {
        const inSeg = item.kind === 'page' && item.chapterNumber === loc.chapter;
        if (inSeg) {
          found = true;
          segHeight += heightOf(item);
        } else if (found) {
          break;
        } else {
          segStart += heightOf(item);
        }
      }
      const denom = segHeight - layoutMeasurement.height;
      let fraction: number;
      if (found && denom > 0) {
        fraction = (contentOffset.y - segStart) / denom;
      } else {
        const max = Math.max(0, contentSize.height - layoutMeasurement.height);
        fraction = max > 0 ? contentOffset.y / max : 0;
      }
      progressAnim.setValue(Math.min(1, Math.max(0, fraction)));
    },
    [progressAnim, slug, screenWidth, pageHeight],
  );

  // Nos paginados, a fração é a posição de leitura dentro do capítulo atual:
  // começa em 0 na primeira página lida (em RTL, a última página física) e
  // vai a 1 na última lida — ou seja, zera a cada capítulo anexado.
  useEffect(() => {
    if (mode !== 'webtoon') {
      const count = segmentPageCount(currentLoc.chapter);
      if (count <= 1) {
        progressAnim.setValue(count === 1 ? 1 : 0);
        return;
      }
      const readingIdx = mode === 'rtl' ? count - currentLoc.page : currentLoc.page - 1;
      progressAnim.setValue(Math.min(1, Math.max(0, readingIdx / (count - 1))));
    }
  }, [mode, currentLoc, segmentPageCount, progressAnim]);

  // Troca de capítulo (ex.: próximo no fim): zera a barra de progresso; o
  // estado da API é escopado por capítulo (apiState/set...) e a página atual
  // é ajustada no render (padrão oficial de ajuste de estado em mudança de prop).
  useEffect(() => {
    progressAnim.setValue(0);
  }, [chapterNumber, progressAnim]);

  // Registro de progresso, estável via ref. Recebe página + capítulo (a lista
  // é contínua, então o capítulo muda conforme a rolagem avança).
  const reportPageRef = useRef(
    (_page: number, _chapterNum: number, _chapterId: string, _segmentPageCount: number) => {},
  );
  useEffect(() => {
    reportPageRef.current = (
      page: number,
      chapterNum: number,
      chapterId: string,
      segmentPageCount: number,
    ) => {
      if (segmentPageCount === 0) {
        return;
      }
      setCurrentLoc({ chapter: chapterNum, page });
      if (page >= segmentPageCount) {
        markRead(slug, chapterNum);
      }
      if (progressTimer.current) {
        clearTimeout(progressTimer.current);
      }
      progressTimer.current = setTimeout(() => {
        setProgress(slug, {
          chapter: chapterNum,
          page,
          pageCount: segmentPageCount,
          updatedAt: Date.now(),
        });
        const seriesId = apiState?.seriesId ?? offlineSeriesId;
        if (user && seriesId && chapterId) {
          void putReadingProgress({
            seriesId,
            chapterId,
            page,
            pageCount: segmentPageCount,
            clientTs: Date.now(),
          }).catch(() => {});
        }
      }, 500);
    };
  });
  const reportPage = useCallback(
    (page: number, chapterNum: number, chapterId: string, segmentPageCount: number) =>
      reportPageRef.current(page, chapterNum, chapterId, segmentPageCount),
    [],
  );

  // Anexa o próximo capítulo ao fim da lista (páginas como se fossem do
  // capítulo atual). Chamado quando a rolagem se aproxima do fim.
  const appendingRef = useRef(false);
  const loadNextChapter = useCallback(() => {
    if (appendingRef.current) {
      return;
    }
    const segs = segmentsRef.current;
    const lastLoaded = segs[segs.length - 1]?.chapterNumber ?? chapterNumber;
    const next = [...chaptersListRef.current]
      .sort((a, b) => a.number - b.number)
      .find((c) => c.number > lastLoaded);
    if (!next) {
      return;
    }
    appendingRef.current = true;
    void (async () => {
      try {
        const localMeta = downloads[chapterKey(slug, next.number)];
        const segPages: ChapterPage[] = localMeta
          ? Array.from({ length: localMeta.pageCount }, (_, i) => ({
              number: i + 1,
              url: localPageUri(slug, next.number, i + 1),
              width: PAGE_WIDTH,
              height: PAGE_HEIGHT,
            }))
          : await fetchChapterPages(next.id, { w: 1080, format: 'webp' });
        setExtraSegments((prev) =>
          prev.some((s) => s.chapterNumber === next.number)
            ? prev
            : [
                ...prev,
                {
                  chapterNumber: next.number,
                  chapterId: next.id,
                  pageCount: segPages.length,
                  pages: segPages,
                },
              ],
        );
      } catch {
        // Falha de rede: próximo gatilho de rolagem tenta de novo.
      } finally {
        appendingRef.current = false;
      }
    })();
  }, [chapterNumber, downloads, slug, setExtraSegments]);

  type ViewableInfo = { viewableItems: { index?: number | null; item?: ReaderItem }[] };
  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: ViewableInfo) => {
      const sorted = viewableItems
        .filter((v) => v.item)
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      if (sorted.length === 0) {
        return;
      }
      const maxIndex = sorted[sorted.length - 1].index ?? 0;
      if (maxIndex >= itemsLengthRef.current - APPEND_LOOKAHEAD) {
        loadNextChapter();
      }
      // Divisórias não reportam progresso; só páginas o fazem.
      const pageViewables = sorted.filter(
        (v): v is { index?: number | null; item: ReaderPageItem } => v.item?.kind === 'page',
      );
      if (pageViewables.length === 0) {
        return;
      }
      const segOf = (num: number) =>
        segmentsRef.current.find((s) => s.chapterNumber === num);
      const firstItem = pageViewables[0].item;
      const lastItem = pageViewables[pageViewables.length - 1].item;
      const lastSeg = segOf(lastItem.chapterNumber);
      // Chegou na última página de um capítulo: reporta ela (markRead dispara).
      const target = lastSeg && lastItem.number >= lastSeg.pageCount ? lastItem : firstItem;
      const targetSeg = segOf(target.chapterNumber);
      reportPage(
        target.number,
        target.chapterNumber,
        targetSeg?.chapterId ?? '',
        targetSeg?.pageCount ?? target.number,
      );
    },
    [reportPage, loadNextChapter],
  );

  // Pré-carrega as próximas páginas (na ordem de leitura).
  const prefetchedRef = useRef(new Set<string>());
  useEffect(() => {
    const seq = mode === 'webtoon' ? items : displayItems;
    const idx = seq.findIndex(
      (i) =>
        i.kind === 'page' && i.chapterNumber === currentLoc.chapter && i.number === currentLoc.page,
    );
    if (idx < 0) {
      return;
    }
    const webtoon = mode === 'webtoon';
    const ahead = webtoon ? WEBTOON_PREFETCH_AHEAD : PREFETCH_AHEAD;
    const urls = seq
      .slice(idx + 1, idx + 1 + ahead + 1)
      .filter((p): p is ReaderPageItem => p.kind === 'page')
      .slice(0, ahead)
      .map((p) => p.url)
      .filter((url) => url.startsWith('http') && !prefetchedRef.current.has(url));
    if (urls.length === 0) {
      return;
    }
    urls.forEach((url) => prefetchedRef.current.add(url));
    void Image.prefetch(urls, webtoon ? 'memory-disk' : 'disk');
  }, [mode, currentLoc, items, displayItems]);

  const keyExtractor = useCallback(
    (item: ReaderItem) =>
      item.kind === 'divider'
        ? `divider:${item.currentChapterNumber}-${item.nextChapterNumber}`
        : `${item.chapterNumber}:${item.number}`,
    [],
  );

  // ------------------------------ Webtoon ---------------------------------
  const renderWebtoonItem = useCallback(
    ({ item }: { item: ReaderItem }) =>
      item.kind === 'divider' ? (
        <View style={styles.webtoonDivider}>
          <ChapterDivider {...item} />
        </View>
      ) : (
        <WebtoonPage
          page={item}
          screenWidth={screenWidth}
          fallbackHeight={pageHeight}
          cacheKey={`${slug}-${item.chapterNumber}-${item.number}`}
        />
      ),
    [screenWidth, pageHeight, slug],
  );

  // ------------------------- Modos horizontais ----------------------------
  const goToDisplayIndex = useCallback(
    (target: number) => {
      if (target < 0 || target >= displayItems.length) {
        return;
      }
      pagedListRef.current?.scrollToIndex({ index: target, animated: true });
    },
    [displayItems.length],
  );

  // direction é em termos de TELA: -1 = esquerda, +1 = direita.
  const handleHorizontalEdge = useCallback(
    (direction: -1 | 1) => {
      const loc = currentLocRef.current;
      const current = displayItems.findIndex(
        (i) =>
          i.kind === 'page' && i.chapterNumber === loc.chapter && i.number === loc.page,
      );
      if (current >= 0) {
        goToDisplayIndex(current + direction);
      }
    },
    [displayItems, goToDisplayIndex],
  );

  const renderHorizontalItem = useCallback(
    ({ item }: { item: ReaderItem }) => {
      if (item.kind === 'divider') {
        return (
          <View
            style={{
              width: listSize.width,
              height: listSize.height,
              justifyContent: 'center',
              padding: spacing.lg,
            }}
          >
            <ChapterDivider {...item} />
          </View>
        );
      }
      return (
        <HorizontalModePage
          page={item}
          viewW={listSize.width}
          viewH={listSize.height}
          scale={scale}
          cacheKey={`${slug}-${item.chapterNumber}-${item.number}`}
          rtl={mode === 'rtl'}
          onEdge={handleHorizontalEdge}
        />
      );
    },
    [listSize.width, listSize.height, scale, slug, mode, handleHorizontalEdge],
  );

  const getHorizontalItemLayout = useCallback(
    (_data: ArrayLike<ReaderItem> | null | undefined, index: number) => ({
      length: listSize.width,
      offset: listSize.width * index,
      index,
    }),
    [listSize.width],
  );

  const handleScrollToIndexFailed = useCallback((info: { index: number }) => {
    setTimeout(() => {
      pagedListRef.current?.scrollToIndex({ index: info.index, animated: false });
    }, 100);
  }, []);

  const handleListLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setListSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
  }, [setListSize]);

  const handleTopBarLayout = useCallback((event: LayoutChangeEvent) => {
    setTopBarHeight(event.nativeEvent.layout.height);
  }, [setTopBarHeight]);

  // O menu fica aberto ao trocar modo/escala: nos modos paginados (LTR/RTL)
  // a seção de escalas aparece na hora, sem reabrir o dropdown.
  // Fecha tocando fora ou no botão do modo.
  const selectMode = useCallback(
    (next: ReaderMode) => {
      setMode(next);
    },
    [setMode],
  );

  const selectScale = useCallback(
    (next: ScaleType) => {
      setScale(next);
    },
    [setScale],
  );

  if (!apiDone && !downloadMeta) {
    return (
      <View style={[styles.notFound, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.notFoundText}>Carregando capítulo…</Text>
      </View>
    );
  }

  if (!hasChapter) {
    return (
      <View style={[styles.notFound, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.notFoundText}>Capítulo não encontrado.</Text>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
        >
          <Text style={styles.backButtonText}>Voltar</Text>
        </Pressable>
      </View>
    );
  }

  const currentModeMeta = READER_MODES.find((m) => m.id === mode) ?? READER_MODES[0];
  const listReady = listSize.width > 0 && listSize.height > 0;

  return (
    <View style={styles.screen}>
      <View
        style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}
        onLayout={handleTopBarLayout}
      >
        <Pressable
          style={styles.iconButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>

        <View style={styles.titleWrap}>
          <Text style={styles.topTitle} numberOfLines={1}>
            {seriesTitle}
          </Text>
          <Text style={styles.topSubtitle} numberOfLines={1}>
            Cap. {currentLoc.chapter} · pág. {currentLoc.page}/{segmentPageCount(currentLoc.chapter)} ·{' '}
            {currentModeMeta.shortLabel}
          </Text>
        </View>

        <Pressable
          style={[styles.iconButton, menuOpen && styles.iconButtonActive]}
          onPress={() => setMenuOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={`Configurações de leitura (modo atual: ${currentModeMeta.label})`}
          hitSlop={8}
        >
          <Ionicons
            name="options-outline"
            size={22}
            color={menuOpen ? colors.primary : colors.text}
          />
        </Pressable>
      </View>

      <View style={styles.listWrap} onLayout={handleListLayout}>
        {mode === 'webtoon' ? (
          <FlashList
            key="webtoon"
            style={{ flex: 1 }}
            data={items}
            keyExtractor={keyExtractor}
            initialScrollIndex={initialIndex}
            renderItem={renderWebtoonItem}
            viewabilityConfig={WEBTOON_VIEWABILITY}
            onViewableItemsChanged={handleViewableItemsChanged}
            onScroll={handleWebtoonScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            drawDistance={WEBTOON_DRAW_DISTANCE}
          />
        ) : !listReady ? null : (
          <FlatList
            key={mode}
            ref={pagedListRef}
            data={displayItems}
            keyExtractor={keyExtractor}
            renderItem={renderHorizontalItem}
            horizontal
            pagingEnabled
            decelerationRate="fast"
            getItemLayout={getHorizontalItemLayout}
            initialScrollIndex={initialIndex}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            viewabilityConfig={VIEWABILITY_CONFIG}
            onViewableItemsChanged={handleViewableItemsChanged}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            windowSize={5}
            showsHorizontalScrollIndicator={false}
          />
        )}
      </View>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <View style={styles.bottomRow}>
          <Text style={styles.bottomPage}>{currentLoc.page}</Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFillWrap,
                mode === 'rtl' ? styles.progressMirror : null,
              ]}
            >
              <Animated.View
                style={[
                  styles.progressFill,
                  { transform: [{ scaleX: progressAnim }] },
                ]}
              />
            </View>
          </View>
          <Text style={styles.bottomPage}>{segmentPageCount(currentLoc.chapter)}</Text>
        </View>
      </View>

      {menuOpen ? (
        <>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
            accessibilityLabel="Fechar menu"
          />
          <View style={[styles.menu, { top: topBarHeight + 4 }]}>
            <Text style={styles.menuSection}>Modo de leitura</Text>
            {READER_MODES.map((item) => {
              const active = item.id === mode;
              return (
                <Pressable
                  key={item.id}
                  style={[styles.menuItem, active && styles.menuItemActive]}
                  onPress={() => selectMode(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons
                    name={item.icon}
                    size={18}
                    color={active ? colors.primary : colors.text}
                  />
                  <Text style={[styles.menuText, active && styles.menuTextActive]}>
                    {item.label}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            })}
            {mode !== 'webtoon' ? (
              <>
                <Text style={styles.menuSection}>Escala da imagem</Text>
                {SCALE_TYPES.map((item) => {
                  const active = item.id === scale;
                  return (
                    <Pressable
                      key={item.id}
                      style={[styles.menuItem, active && styles.menuItemActive]}
                      onPress={() => selectScale(item.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.menuText, active && styles.menuTextActive]}>
                        {item.label}
                      </Text>
                      {active ? (
                        <Ionicons name="checkmark" size={18} color={colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  listWrap: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonActive: {
    backgroundColor: colors.surfaceElevated,
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  topTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  topSubtitle: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 1,
  },
  bottomBar: {
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  bottomPage: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    minWidth: 24,
    textAlign: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceElevated,
  },
  progressFillWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 8,
    borderRadius: 4,
  },
  progressMirror: {
    transform: [{ scaleX: -1 }],
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    borderRadius: 4,
    backgroundColor: colors.primary,
    transformOrigin: 'left center',
  },
  webtoonDivider: {
    height: WEBTOON_DIVIDER_HEIGHT,
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  dividerWrap: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  dividerCurrent: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  dividerLine: {
    width: 48,
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  dividerEyebrow: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  dividerNext: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  menu: {
    position: 'absolute',
    right: spacing.md,
    minWidth: 260,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: spacing.xs,
    zIndex: 10,
    elevation: 10,
  },
  menuSection: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  menuItemActive: {
    backgroundColor: colors.surface,
  },
  menuText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '500',
  },
  menuTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  notFound: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundText: {
    color: colors.textMuted,
    fontSize: 15,
  },
  backButton: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
  },
  backButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});