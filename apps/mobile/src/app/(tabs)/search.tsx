import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  MOCK_SERIES,
  rankingSeries,
  type MockSeries,
  type SeriesStatus,
  type SeriesType,
} from '@/lib/mock';
import { SeriesCard } from '@/components/SeriesCard';
import { useApiMode } from '@/lib/useApiMode';
import { fetchRanking, searchSeries } from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

interface ChipOption {
  label: string;
  value: string;
}

const TYPE_OPTIONS: ChipOption[] = [
  { label: 'Todos', value: 'all' },
  { label: 'Mangá', value: 'manga' },
  { label: 'Manhwa', value: 'manhwa' },
  { label: 'Manhua', value: 'manhua' },
  { label: 'Outro', value: 'other' },
];

const STATUS_OPTIONS: ChipOption[] = [
  { label: 'Todos', value: 'all' },
  { label: 'Em andamento', value: 'ongoing' },
  { label: 'Concluídos', value: 'completed' },
];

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
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * 2) / 3);
  const apiMode = useApiMode();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | SeriesType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SeriesStatus>('all');
  const [genreFilter, setGenreFilter] = useState<string | null>(null);
  const [apiResults, setApiResults] = useState<MockSeries[]>([]);
  const [apiLoading, setApiLoading] = useState(false);

  const genreOptions = useMemo<ChipOption[]>(() => {
    const genres = [...new Set(MOCK_SERIES.flatMap((series) => series.genres))].sort();
    return [{ label: 'Todos', value: '' }, ...genres.map((genre) => ({ label: genre, value: genre }))];
  }, []);

  const hasFacets = typeFilter !== 'all' || statusFilter !== 'all' || genreFilter !== null;
  const searching = query.trim().length > 0;

  const results = useMemo(() => {
    const term = fold(query.trim());
    if (!term && typeFilter === 'all' && statusFilter === 'all' && genreFilter === null) {
      return rankingSeries(6);
    }
    return MOCK_SERIES.filter((series) => {
      if (term) {
        const haystack = fold(`${series.title} ${series.author} ${series.genres.join(' ')}`);
        if (!haystack.includes(term)) {
          return false;
        }
      }
      if (typeFilter !== 'all' && series.type !== typeFilter) {
        return false;
      }
      if (statusFilter !== 'all' && series.status !== statusFilter) {
        return false;
      }
      if (genreFilter && !series.genres.includes(genreFilter)) {
        return false;
      }
      return true;
    });
  }, [query, typeFilter, statusFilter, genreFilter]);

  const clearFilters = () => {
    setTypeFilter('all');
    setStatusFilter('all');
    setGenreFilter(null);
  };

  // Modo API: busca remota com debounce. Sem termo/filtros, mostra o ranking
  // semanal (a API exige q ou algum filtro). Gênero não tem endpoint de lista,
  // então o filtro de gênero só existe no mock.
  useEffect(() => {
    if (!apiMode) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setApiLoading(true);
      const term = query.trim();
      const type =
        typeFilter !== 'all' && typeFilter !== 'other' ? typeFilter : undefined;
      const status = statusFilter !== 'all' ? statusFilter : undefined;
      const run =
        !term && !type && !status
          ? fetchRanking('weekly', 6)
          : searchSeries({ q: term || undefined, type, status, limit: 30 }).then(
              (r) => r.results,
            );
      run
        .then((list) => {
          if (!cancelled) {
            setApiResults(list);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setApiResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setApiLoading(false);
          }
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [apiMode, query, typeFilter, statusFilter]);

  const displayed = apiMode ? apiResults : results;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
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

      <ChipRow
        label="Tipo"
        options={
          apiMode ? TYPE_OPTIONS.filter((option) => option.value !== 'other') : TYPE_OPTIONS
        }
        value={typeFilter}
        onSelect={(value) => setTypeFilter(value as 'all' | SeriesType)}
      />
      <ChipRow
        label="Status"
        options={STATUS_OPTIONS}
        value={statusFilter}
        onSelect={(value) => setStatusFilter(value as 'all' | SeriesStatus)}
      />
      {!apiMode ? (
        <ChipRow
          label="Gênero"
          options={genreOptions}
          value={genreFilter ?? ''}
          onSelect={(value) => setGenreFilter(value === '' ? null : value)}
        />
      ) : null}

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

      <Text style={styles.sectionTitle}>
        {apiLoading
          ? 'Buscando…'
          : searching || hasFacets
            ? `${displayed.length} resultado(s)`
            : 'Em alta agora'}
      </Text>
      {displayed.length === 0 ? (
        <Text style={styles.empty}>
          {searching
            ? `Nada encontrado para “${query.trim()}”.`
            : 'Nada encontrado com esses critérios.'}
        </Text>
      ) : (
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
  clearButton: {
    marginTop: spacing.md,
    alignSelf: 'flex-start',
  },
  clearButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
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
});
