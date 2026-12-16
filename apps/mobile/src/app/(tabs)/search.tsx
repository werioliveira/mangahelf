import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Series } from '@/lib/types';
import { SeriesCard } from '@/components/SeriesCard';
import {
  fetchFilters,
  fetchRanking,
  searchSeries,
  type FilterOptionData,
  type FiltersData,
  type SearchParams,
} from '@/lib/api/services';
import { useLibraryStore } from '@/lib/store';
import { colors, radius, spacing } from '@/lib/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ChipOption {
  label: string;
  value: string;
}

const PAGE_SIZE = 30;

const FALLBACK_TYPES: FilterOptionData[] = [
  { value: 'Manga', label: 'Manga' },
  { value: 'Manhwa', label: 'Manhwa' },
  { value: 'Manhua', label: 'Manhua' },
];

const FALLBACK_STATUSES: FilterOptionData[] = [
  { value: 'ongoing', label: 'Em andamento' },
  { value: 'completed', label: 'Concluídos' },
  { value: 'hiatus', label: 'Hiato' },
  { value: 'cancelled', label: 'Cancelado' },
];

const FALLBACK_ACCESSES: FilterOptionData[] = [
  { value: 'public', label: 'Público' },
  { value: 'vip_only', label: 'VIP' },
  { value: 'early_access', label: 'Acesso antecipado' },
];

const SORT_OPTIONS: FilterOptionData[] = [
  { value: 'relevance', label: 'Relevância' },
  { value: 'views', label: 'Mais visualizados' },
  { value: 'rating', label: 'Melhor avaliado' },
  { value: 'updated', label: 'Atualizado recentemente' },
];

const FALLBACK_GENRES: FilterOptionData[] = [
  'Ação',
  'Aventura',
  'Comédia',
  'Drama',
  'Fantasia',
  'Ficção Científica',
  'Romance',
  'Terror',
  'Mistério',
  'Slice of Life',
  'Esportes',
  'Artes Marciais',
  'Cultivo',
  'Isekai',
  'Sobrenatural',
  'Histórico',
  'Escolar',
  'Psicológico',
  'Seinen',
  'Shounen',
  'Shoujo',
  'Josei',
  'Ecchi',
  'Harem',
  'Mecha',
  'Militar',
  'Música',
  'Vida Cotidiana',
].map((genre) => ({ value: genre, label: genre }));

function withAll(options: FilterOptionData[]): ChipOption[] {
  return [{ label: 'Todos', value: 'all' }, ...options];
}

function resolveOptions(
  dynamic: FilterOptionData[] | undefined,
  fallback: FilterOptionData[],
): FilterOptionData[] {
  return dynamic && dynamic.length > 0 ? dynamic : fallback;
}

function ChipRow({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: ChipOption[];
  value: string;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                style={[styles.chip, selected ? styles.chipSelected : null]}
                onPress={() => onSelect(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * 2) / 3);
  const includeAdult = useLibraryStore((state) => state.includeAdult);
  const setIncludeAdult = useLibraryStore((state) => state.setIncludeAdult);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [accessFilter, setAccessFilter] = useState('all');
  const [genreFilter, setGenreFilter] = useState('all');
  const [sortFilter, setSortFilter] = useState('relevance');
  const [tagInput, setTagInput] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filtersData, setFiltersData] = useState<FiltersData | null>(null);
  const [apiResults, setApiResults] = useState<Series[]>([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [totalResults, setTotalResults] = useState<number | null>(null);
  const [isRankingMode, setIsRankingMode] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const resultsRef = useRef<Series[]>([]);
  const loadingMoreRef = useRef(false);
  const paramsRef = useRef<SearchParams | null>(null);
  const requestKeyRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    fetchFilters()
      .then((data) => {
        if (!cancelled) {
          setFiltersData(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const typeOptions = useMemo(
    () => withAll(resolveOptions(filtersData?.types, FALLBACK_TYPES)),
    [filtersData],
  );
  const statusOptions = useMemo(
    () => withAll(resolveOptions(filtersData?.statuses, FALLBACK_STATUSES)),
    [filtersData],
  );
  const accessOptions = useMemo(
    () => withAll(resolveOptions(filtersData?.accesses, FALLBACK_ACCESSES)),
    [filtersData],
  );
  const genreOptions = useMemo(
    () => withAll(resolveOptions(filtersData?.genres, FALLBACK_GENRES)),
    [filtersData],
  );
  const sortOptions = useMemo(
    () => resolveOptions(filtersData?.sortOptions, SORT_OPTIONS),
    [filtersData],
  );

  const normalizedTag = tagInput.trim().toLowerCase().replace(/\s+/g, '-');
  const hasFacets =
    typeFilter !== 'all' ||
    statusFilter !== 'all' ||
    accessFilter !== 'all' ||
    genreFilter !== 'all' ||
    sortFilter !== 'relevance' ||
    normalizedTag.length > 0 ||
    includeAdult;
  const searching = query.trim().length > 0;

  const activeFilters = useMemo(() => {
    const labelOf = (options: ChipOption[], value: string) =>
      options.find((option) => option.value === value)?.label ?? value;
    return [
      genreFilter !== 'all' && {
        key: 'genre',
        label: `Gênero: ${labelOf(genreOptions, genreFilter)}`,
      },
      typeFilter !== 'all' && { key: 'type', label: `Tipo: ${labelOf(typeOptions, typeFilter)}` },
      statusFilter !== 'all' && {
        key: 'status',
        label: `Status: ${labelOf(statusOptions, statusFilter)}`,
      },
      accessFilter !== 'all' && {
        key: 'access',
        label: `Acesso: ${labelOf(accessOptions, accessFilter)}`,
      },
      sortFilter !== 'relevance' && {
        key: 'sort',
        label: `Ordem: ${sortOptions.find((option) => option.value === sortFilter)?.label ?? sortFilter}`,
      },
      normalizedTag && { key: 'tag', label: `Tag: ${normalizedTag}` },
      includeAdult && { key: 'adult', label: 'Conteúdo +18' },
    ].filter(Boolean) as { key: string; label: string }[];
  }, [
    genreFilter,
    typeFilter,
    statusFilter,
    accessFilter,
    sortFilter,
    normalizedTag,
    includeAdult,
    genreOptions,
    typeOptions,
    statusOptions,
    accessOptions,
    sortOptions,
  ]);

  const clearFilters = () => {
    setTypeFilter('all');
    setStatusFilter('all');
    setAccessFilter('all');
    setGenreFilter('all');
    setSortFilter('relevance');
    setTagInput('');
    setIncludeAdult(false);
  };

  const clearFilter = (key: string) => {
    if (key === 'genre') setGenreFilter('all');
    if (key === 'type') setTypeFilter('all');
    if (key === 'status') setStatusFilter('all');
    if (key === 'access') setAccessFilter('all');
    if (key === 'sort') setSortFilter('relevance');
    if (key === 'tag') setTagInput('');
    if (key === 'adult') setIncludeAdult(false);
  };

  // Busca remota com debounce. Sem termo/filtros, mantém o "Em alta" (ranking
  // semanal). Com qualquer filtro, vai para /search sempre com sort (a API
  // exige q ou algum filtro), paginando por offset até o total.
  useEffect(() => {
    let cancelled = false;
    const term = query.trim();
    const type = typeFilter !== 'all' ? typeFilter : undefined;
    const status = statusFilter !== 'all' ? statusFilter : undefined;
    const access = accessFilter !== 'all' ? accessFilter : undefined;
    const genreSlugs = genreFilter !== 'all' ? genreFilter : undefined;
    const useRanking =
      !term &&
      !type &&
      !status &&
      !access &&
      !genreSlugs &&
      !normalizedTag &&
      sortFilter === 'relevance' &&
      !includeAdult;
    const searchParams: SearchParams | null = useRanking
      ? null
      : {
          q: term || undefined,
          type,
          status,
          access,
          genre_slugs: genreSlugs,
          sort: sortFilter,
          tag: normalizedTag || undefined,
          include_adult: includeAdult || undefined,
          limit: PAGE_SIZE,
          offset: 0,
        };
    const requestKey = JSON.stringify(searchParams ?? { ranking: true });
    requestKeyRef.current = requestKey;
    paramsRef.current = searchParams;
    const timer = setTimeout(() => {
      setApiLoading(true);
      const run = useRanking
        ? fetchRanking('weekly', 6).then((list) => ({ list, total: list.length }))
        : searchSeries(searchParams as SearchParams).then((r) => ({
            list: r.results,
            total: r.total,
          }));
      run
        .then(({ list, total }) => {
          if (!cancelled && requestKeyRef.current === requestKey) {
            resultsRef.current = list;
            setApiResults(list);
            setTotalResults(total);
            setIsRankingMode(useRanking);
          }
        })
        .catch(() => {
          if (!cancelled && requestKeyRef.current === requestKey) {
            resultsRef.current = [];
            setApiResults([]);
            setTotalResults(0);
            setIsRankingMode(useRanking);
          }
        })
        .finally(() => {
          if (!cancelled && requestKeyRef.current === requestKey) {
            setApiLoading(false);
          }
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    query,
    typeFilter,
    statusFilter,
    accessFilter,
    genreFilter,
    sortFilter,
    normalizedTag,
    includeAdult,
  ]);

  async function loadMore() {
    const params = paramsRef.current;
    if (!params || loadingMoreRef.current || apiLoading) {
      return;
    }
    const current = resultsRef.current;
    if (totalResults !== null && current.length >= totalResults) {
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const requestKey = requestKeyRef.current;
    try {
      const res = await searchSeries({ ...params, offset: current.length });
      if (requestKeyRef.current !== requestKey) {
        return;
      }
      const known = new Set(resultsRef.current.map((item) => item.id));
      const merged = [...resultsRef.current, ...res.results.filter((item) => !known.has(item.id))];
      resultsRef.current = merged;
      setApiResults(merged);
      setTotalResults(res.total);
    } catch {
      // Mantém os resultados já carregados; usuário pode tentar de novo.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  const displayed = apiResults;
  const hasMore =
    !isRankingMode && totalResults !== null && displayed.length > 0 && displayed.length < totalResults;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
    >
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar por título, autor ou gênero…"
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel="Buscar séries"
      />

      <View style={styles.filterToggleRow}>
        <Pressable
          onPress={() => setShowFilters((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showFilters }}
          accessibilityLabel="Filtros"
          style={[styles.filterToggle, showFilters ? styles.filterToggleActive : null]}
        >
          <Ionicons
            name="options-outline"
            size={16}
            color={showFilters ? '#ffffff' : colors.textMuted}
          />
          <Text style={[styles.filterToggleText, showFilters ? styles.filterToggleTextActive : null]}>
            Filtros
          </Text>
          {activeFilters.length > 0 ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeFilters.length}</Text>
            </View>
          ) : null}
        </Pressable>
        {hasFacets ? (
          <Pressable
            onPress={clearFilters}
            accessibilityRole="button"
            accessibilityLabel="Limpar filtros"
            style={styles.clearButton}
          >
            <Text style={styles.clearButtonText}>Limpar filtros</Text>
          </Pressable>
        ) : null}
      </View>

      {showFilters ? (
        <View style={styles.filterPanel}>
          <View style={styles.activeRow}>
            <Text style={styles.activeLabel}>Filtros ativos:</Text>
            {activeFilters.length === 0 ? (
              <Text style={styles.activeEmpty}>Nenhum filtro aplicado</Text>
            ) : (
              <>
                {activeFilters.map((filter) => (
                  <Pressable
                    key={filter.key}
                    onPress={() => clearFilter(filter.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover filtro ${filter.label}`}
                    style={styles.activeChip}
                  >
                    <Text style={styles.activeChipText}>{filter.label}</Text>
                    <Ionicons name="close" size={12} color={colors.text} />
                  </Pressable>
                ))}
                <Pressable
                  onPress={clearFilters}
                  accessibilityRole="button"
                  accessibilityLabel="Limpar todos os filtros"
                >
                  <Text style={styles.clearAllText}>Limpar todos</Text>
                </Pressable>
              </>
            )}
          </View>

          <ChipRow label="Gênero" options={genreOptions} value={genreFilter} onSelect={setGenreFilter} />
          <ChipRow label="Tipo" options={typeOptions} value={typeFilter} onSelect={setTypeFilter} />
          <ChipRow
            label="Status"
            options={statusOptions}
            value={statusFilter}
            onSelect={setStatusFilter}
          />
          <ChipRow
            label="Acesso"
            options={accessOptions}
            value={accessFilter}
            onSelect={setAccessFilter}
          />
          <ChipRow label="Ordenação" options={sortOptions} value={sortFilter} onSelect={setSortFilter} />

          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Conteúdo +18</Text>
            <View style={styles.adultRow}>
              <Switch
                value={includeAdult}
                onValueChange={setIncludeAdult}
                trackColor={{ false: colors.surfaceElevated, true: colors.primary }}
                thumbColor="#ffffff"
                accessibilityLabel="Mostrar conteúdo +18"
              />
              <View style={styles.adultInfo}>
                <Text style={styles.adultLabel}>Mostrar conteúdo +18</Text>
                <Text style={styles.adultHint}>
                  Quando desligado, séries com tag +18 são ocultadas da busca.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Tag</Text>
            <TextInput
              value={tagInput}
              onChangeText={setTagInput}
              placeholder="Filtrar por tag (slug)"
              placeholderTextColor={colors.textMuted}
              style={styles.tagInput}
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel="Filtrar por tag"
            />
          </View>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>
        {apiLoading
          ? 'Buscando…'
          : searching || hasFacets
            ? `${totalResults ?? displayed.length} resultado(s)`
            : 'Em alta agora'}
      </Text>
      {displayed.length === 0 && !apiLoading ? (
        <Text style={styles.empty}>
          {searching
            ? `Nada encontrado para "${query.trim()}".`
            : 'Nada encontrado com esses critérios.'}
        </Text>
      ) : (
        <>
          <View style={styles.grid}>
            {displayed.map((series) => (
              <SeriesCard
                key={series.id}
                series={series}
                width={cardWidth}
                style={styles.gridCard}
              />
            ))}
          </View>
          {hasMore ? (
            <View style={styles.loadMoreWrap}>
              {loadingMore ? (
                <View style={styles.loadMoreContent}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.loadMoreText}>Carregando…</Text>
                </View>
              ) : (
                <Pressable
                  style={styles.loadMoreButton}
                  onPress={() => void loadMore()}
                  accessibilityRole="button"
                  accessibilityLabel="Carregar mais resultados"
                >
                  <Text style={styles.loadMoreText}>
                    Carregar mais ({displayed.length} de {totalResults})
                  </Text>
                </Pressable>
              )}
            </View>
          ) : totalResults !== null && !isRankingMode && displayed.length > 0 ? (
            <Text style={styles.showingText}>
              Exibindo {displayed.length} de {totalResults} resultado(s)
            </Text>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  filterToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  filterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  filterToggleActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterToggleText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  filterToggleTextActive: {
    color: '#ffffff',
  },
  filterBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  filterBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  clearButton: {
    paddingVertical: spacing.sm,
  },
  clearButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  filterPanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  activeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  activeLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  activeEmpty: {
    color: colors.textMuted,
    fontSize: 13,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  activeChipText: {
    color: colors.text,
    fontSize: 12,
  },
  clearAllText: {
    color: colors.textMuted,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  filterGroup: {
    marginTop: spacing.lg,
  },
  filterLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingRight: spacing.md,
  },
  chip: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: '#ffffff',
  },
  adultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  adultInfo: {
    flex: 1,
  },
  adultLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  adultHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  tagInput: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  gridCard: {
    marginRight: 0,
  },
  loadMoreWrap: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  loadMoreContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  loadMoreButton: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  loadMoreText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  showingText: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
