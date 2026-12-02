# Plano: Sistema de Histórico de Leitura

## Objetivo
Implementar o histórico de leitura: manter no perfil do usuário quais mangás ele
está lendo no momento e qual foi o último capítulo (e página) que leu, para
"continuar de onde parou".

## Modelo de dados (migration nova, aditiva)
1) reading_progress  (uma linha por usuário + série; é o "continuar lendo")
   - user_id, series_id  -> PK composta
   - last_chapter_id (FK chapters, ON DELETE SET NULL)
   - last_chapter_number numeric (denormalizado, para exibir mesmo se o
     capítulo for removido/renumerado)
   - last_page int (posição dentro do capítulo, 1-based)
   - page_count int (para calcular % do capítulo)
   - finished_chapter bool (chegou à última página)
   - updated_at timestamptz (índice por user_id, updated_at desc)
2) chapter_reads  (marca de "lido" por capítulo, para checks na lista)
   - user_id, chapter_id -> PK composta, read_at
   - preencher quando o usuário termina o capítulo (última página)
Sempre referenciar por chapter_id (nunca só pelo número), porque a renumeração
em lote pode mudar números.

## Endpoints (autenticados, prefixo /me)
- PUT  /me/reading-progress
  body: { series_id, chapter_id, page, page_count, client_ts }
  Upsert idempotente. Validar que o capítulo pertence à série e está publicado.
  Ignorar escrita mais antiga que o updated_at gravado (proteção contra
  requisições fora de ordem e múltiplos dispositivos). Se page == page_count,
  marcar finished_chapter e inserir em chapter_reads.
- GET  /me/reading-history?cursor=&limit=20
  Lista por updated_at desc, paginada por cursor. Cada item traz: série (slug,
  título, capa), último capítulo (id, número, título), página, % lido, se
  terminou, e "próximo capítulo" já resolvido (o próximo publicado em ordem
  numérica, considerando decimais como 10.5; null se for o último).
- GET  /me/reading-progress/{series_id}
  Usado na página da série para o botão "Continuar do cap. X". Inclui o
  conjunto de chapter_ids lidos da série.
- DELETE /me/reading-history/{series_id}  (remove uma série do histórico)
- DELETE /me/reading-history              (limpa tudo; pedir confirmação no front)
Regras: rate limit por usuário no PUT; payload validado; erros com código
estável; resposta 204 no PUT para ser barata.

## Regras de negócio
- "Está lendo" = série com progresso salvo. Ao terminar o último capítulo
  publicado, a série continua no histórico com a marca "Em dia" (e volta a
  aparecer como "Novo capítulo" se sair um capítulo posterior ao lido).
- Reler um capítulo anterior atualiza o último lido para esse capítulo (o
  histórico é "mais recente", não "mais avançado"), mas chapter_reads só
  acumula.
- Se o último capítulo for despublicado ou excluído, o GET resolve para o
  capítulo publicado mais próximo e nunca devolve erro nem link quebrado.
- Respeitar privacidade: campo users.history_enabled (default true). Se false,
  o PUT retorna 204 sem gravar e o GET devolve lista vazia; deixar a opção
  "Pausar histórico" no perfil.

## Frontend (Next.js)
1) Hook useReadingProgress no leitor:
   - Envia o progresso com debounce (~1,5 s) ao mudar de página, ao terminar o
     capítulo e ao trocar de capítulo; flush com navigator.sendBeacon (ou
     fetch keepalive) em visibilitychange/pagehide.
   - Não envia se a página não mudou; falhas são silenciosas com retry leve
     (não bloquear a leitura nem mostrar erro).
   - Ao abrir um capítulo com progresso salvo para ele, retomar na página
     guardada (scroll/posição), com opção discreta "Voltar ao início".
2) Usuário anônimo: guardar o mesmo progresso em localStorage (chave versionada)
   e, ao logar, enviar em lote e mesclar com o do servidor (vence o mais
   recente por updated_at). Limitar o tamanho local (ex.: 50 séries).
3) Perfil do usuário (/perfil/historico ou aba no perfil):
   - Seção "Continuar lendo": cards com capa, título, "Cap. 42 · pág. 7/20",
     barra de progresso, tempo relativo ("há 2 horas") e botão Continuar
     (vai direto ao capítulo/página) e Próximo capítulo quando terminou.
   - Menu por item: remover do histórico. Botão "Limpar histórico" com
     confirmação e toggle "Pausar histórico".
   - Scroll infinito ou "Carregar mais" por cursor, estados de loading,
     vazio ("Você ainda não começou nenhuma leitura") e erro.
4) Página da série: botão principal "Continuar do cap. X" (ou "Começar a ler"
   se não houver progresso) e check nos capítulos já lidos da lista.
5) (Opcional) Carrossel "Continuar lendo" na home para usuário logado.

## Performance e confiabilidade
- Índices: (user_id, updated_at desc) e FK de series/chapters.
- O PUT deve ser uma única query de upsert; nada de ler antes de gravar.
- GET do histórico em uma query com JOIN (série + capítulo + próximo capítulo),
  sem N+1.
- Gravação de leitura nunca pode atrasar nem quebrar o leitor.
- Testes: tabela de casos do upsert (ordem inversa, capítulo despublicado,
  série diferente, history_enabled=false), teste de integração dos endpoints,
  e teste do hook (debounce e flush no pagehide).

## Restrições
- Manter o estilo atual do projeto (Tailwind, componentes de _components/ui,
  textos em pt-BR, erros com código estável).
- Migrations aditivas, sem tocar nas tabelas de upload/worker.
- Não exigir login para ler; o histórico server-side só vale para logados.

## Entregue
1) Plano de mudanças por arquivo (Go e Next).
2) Migration SQL completa.
3) Código Go: repository, service, handlers e rotas, com os testes.
4) Código Next: hook, cliente da API, página de histórico, botão "Continuar"
   na série e integração no leitor.
5) Lista de casos de borda tratados (multi-dispositivo, capítulo removido ou
   renumerado, usuário anônimo que loga, aba em segundo plano, capítulo
   decimal, série sem capítulos publicados).

Antes de codar, liste as suposições que fizer sobre o handler do leitor, o
middleware de auth e o schema de series/chapters, e me pergunte o que não
estiver claro.
