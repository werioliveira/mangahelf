// Package observability expõe métricas Prometheus e helpers de log estruturado
// para o pipeline de upload de capítulos.
package observability

import (
	"net/http"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	dto "github.com/prometheus/client_model/go"
)

const ns = "mangashelf"

var reg = prometheus.NewRegistry()

var (
	uploadItemsTotal = promauto.With(reg).NewCounterVec(
		prometheus.CounterOpts{
			Namespace: ns,
			Name:      "upload_items_total",
			Help:      "Total de itens de upload por estágio e resultado.",
		},
		[]string{"stage", "outcome"},
	)

	uploadItemDurationSeconds = promauto.With(reg).NewHistogramVec(
		prometheus.HistogramOpts{
			Namespace: ns,
			Name:      "upload_item_duration_seconds",
			Help:      "Duração do processamento de itens de upload por estágio.",
			Buckets:   []float64{0.1, 0.5, 1, 2, 5, 10, 30, 60, 120},
		},
		[]string{"stage"},
	)

	uploadQueueSize = promauto.With(reg).NewGauge(
		prometheus.GaugeOpts{
			Namespace: ns,
			Name:      "upload_queue_size",
			Help:      "Tamanho atual da fila de ingestão (itens com status queued).",
		},
	)

	uploadFailuresTotal = promauto.With(reg).NewCounterVec(
		prometheus.CounterOpts{
			Namespace: ns,
			Name:      "upload_failures_total",
			Help:      "Total de falhas de upload por estágio.",
		},
		[]string{"stage"},
	)

	reaperActionsTotal = promauto.With(reg).NewCounterVec(
		prometheus.CounterOpts{
			Namespace: ns,
			Name:      "reaper_actions_total",
			Help:      "Total de ações executadas pelo reaper.",
		},
		[]string{"action", "result"},
	)

	rateLimitRejectionsTotal = promauto.With(reg).NewCounterVec(
		prometheus.CounterOpts{
			Namespace: ns,
			Name:      "rate_limit_rejections_total",
			Help:      "Total de rejeições de rate limit por usuário.",
		},
		[]string{"user_id"},
	)

	duplicateChapterWarningsTotal = promauto.With(reg).NewCounter(
		prometheus.CounterOpts{
			Namespace: ns,
			Name:      "duplicate_chapter_warnings_total",
			Help:      "Total de avisos de capítulo duplicado detectado por checksum.",
		},
	)
)

// Init inicializa o registro de métricas (chamado no bootstrap dos processos).
func Init() {
	// As métricas são registradas ao serem criadas via promauto.
}

// Handler devolve um handler HTTP que expõe as métricas no formato Prometheus.
func Handler() http.Handler {
	return promhttp.HandlerFor(reg, promhttp.HandlerOpts{})
}

// Gather expõe o registro (útil em testes).
func Gather() ([]*dto.MetricFamily, error) {
	return reg.Gather()
}

// RecordItem conta um item de upload num estágio com determinado resultado.
func RecordItem(stage, outcome string) {
	uploadItemsTotal.WithLabelValues(stage, outcome).Inc()
}

// ObserveItemDuration observa a duração de um estágio de processamento.
func ObserveItemDuration(stage string, d time.Duration) {
	uploadItemDurationSeconds.WithLabelValues(stage).Observe(d.Seconds())
}

// SetQueueSize ajusta o tamanho atual da fila de ingestão.
func SetQueueSize(n float64) {
	uploadQueueSize.Set(n)
}

// IncFailures incrementa o contador de falhas de um estágio.
func IncFailures(stage string) {
	uploadFailuresTotal.WithLabelValues(stage).Inc()
}

// IncReaperAction conta uma ação executada pelo reaper.
func IncReaperAction(action, result string) {
	reaperActionsTotal.WithLabelValues(action, result).Inc()
}

// IncRateLimitRejection conta uma rejeição de rate limit por usuário.
func IncRateLimitRejection(userID string) {
	rateLimitRejectionsTotal.WithLabelValues(userID).Inc()
}

// IncDuplicateWarning conta um aviso de capítulo duplicado por checksum.
func IncDuplicateWarning() {
	duplicateChapterWarningsTotal.Inc()
}
