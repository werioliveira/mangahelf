# Plano de implementação: upload de capítulos com travas de teste

Stack: Next.js, Go, PostgreSQL, Redis (Asynq) e SeaweedFS (S3). Fluxo alvo: o navegador envia cada CBZ direto ao S3 por multipart, um worker Go extrai e valida, e o usuário revisa e reordena as páginas antes de publicar.

## Regras de uso deste plano

1. **Nenhuma etapa começa antes de a trava (gate) da anterior estar verde.** Verde significa: todos os testes listados passam e as métricas batem as metas.
2. Cada etapa tem objetivo, passos, testes e trava. Se uma trava falhar, corrige-se ali; não se avança "com a promessa de arrumar depois".
3. Toda trava precisa de **evidência**: log, print de métrica, saída de teste ou vídeo curto. Anexar na descrição do PR.
4. Mudanças fora do escopo da etapa atual ficam para depois. Uma etapa, um PR (ou poucos), sempre revertível.
5. As metas numéricas são ponto de partida. Meça na Etapa 0, ajuste os valores com dados reais e registre a decisão.

## Arquitetura alvo

- **Front:** fatia o arquivo (`file.slice`), pede URLs pré-assinadas por parte, envia direto ao S3 e avisa a API ao terminar. Nunca lê o arquivo inteiro em memória.
- **API Go:** cria lote e itens, assina partes, completa o multipart e enfileira o job. Não recebe bytes de imagem.
- **Worker Go:** processo separado, concorrência baixa. Baixa o CBZ, extrai, valida, mede, calcula SHA-256, grava páginas com chave opaca, gera miniaturas e cria o capítulo como rascunho.
- **Banco:** fonte da verdade do estado e da ordem das páginas. Redis só carrega jobs.
- **Revisão:** o usuário reordena, remove e renumera. A ordem vive só no banco (`position`), então reordenar não move arquivos no storage.

## Fixtures de teste (criar na Etapa 0)

Todas as etapas usam este conjunto, versionado em `testdata/`:

| Fixture | Conteúdo | Para provar |
| --- | --- | --- |
| `ok_small.cbz` | 20 JPEGs `001.jpg`... | caminho feliz |
| `mixed_names.cbz` | `001.jpg`, `001_002.jpg`, `002_001.png`, `010.jpg`, `2.jpg` | ordenação natural |
| `junk.cbz` | imagens + `__MACOSX/`, `.DS_Store`, `Thumbs.db`, `leia-me.txt` | itens ignorados com aviso |
| `webp_avif.cbz` | WebP válidos e um AVIF | decodificação e erro explícito |
| `webtoon.cbz` | 3 imagens 800x15000 | limite por pixels totais, não por altura |
| `big_300.cbz` | 300 páginas | revisão e memória |
| `corrupt.cbz` | zip truncado | falha isolada |
| `fake_image.cbz` | `.jpg` que é texto | validação por conteúdo |
| `zipbomb.cbz` | alta razão de compressão | limites de segurança |
| `slip.cbz` | entrada `../../x.jpg` | path traversal |
| `password.cbz` | zip com senha | erro claro |
| `dup_number/` | dois arquivos "Cap 12" | conflito de número |
| `large_1gb.bin` | arquivo de 1 GB | multipart e retomada |

Gere também um script que cria 100 CBZs sintéticos (\~20 MB cada, 2 GB no total) para a Etapa 10.

## Etapa 0: Baseline e diagnóstico

**Objetivo:** saber de onde partimos antes de mexer em qualquer coisa.

**Passos**

1. Fazer o `coverUrl()` devolver uma URL que o navegador carrega; adicionar o host do storage em `images.remotePatterns`.
2. Registrar a configuração atual do SeaweedFS (master, volume, filer, gateway S3, portas, réplicas) em `docs/storage.md`.
3. Medir o fluxo atual: tempo e memória do navegador e da API ao enviar um arquivo de 200 MB. Guardar os números.
4. Criar a pasta `testdata/` e os scripts de geração das fixtures.
5. Subir CI com lint, `go vet`, testes Go e testes do front.

**Testes**

- Capa existente aparece na página da série, na home e no admin.
- Pipeline de CI roda em PR e falha com teste quebrado.

**Trava**

- [ ] Capas carregam em todas as telas.
- [ ] Baseline documentado (tempo, memória do browser, memória da API).
- [ ] Fixtures geradas e commitadas (exceto as grandes, geradas por script).
- [ ] CI verde.

## Etapa 1: SeaweedFS e S3 confiáveis

**Objetivo:** o storage aguenta multipart, CORS e reinício sem perder dado.

**Passos**

1. Docker Compose com master, volume, filer e gateway S3, volumes persistentes e health checks.
2. Escolher o store do filer para produção (PostgreSQL ou outro externo) e a replicação desejada; registrar a decisão.
3. Criar bucket e credenciais separadas: uma para API/worker (leitura e escrita) e outra somente leitura para servir imagens.
4. Configurar CORS no bucket para `PUT` da origem do front, expondo o header `ETag`. Se a versão do SeaweedFS não suportar CORS por bucket, colocar um nginx na frente do gateway com esses headers.
5. Criar o pacote Go `storage` com interface pequena: `PresignPutPart`, `CreateMultipart`, `CompleteMultipart`, `AbortMultipart`, `Head`, `Get` (stream), `Put`, `Delete`, `DeletePrefix`.
6. Política de expiração do prefixo `staging/` (TTL) e métricas Prometheus do SeaweedFS.

**Testes (integração com SeaweedFS real em container)**

- Multipart de 1 GB: criar, assinar partes, enviar por `curl`/código, completar, `Head` confere tamanho e checksum.
- Abortar multipart no meio libera o espaço.
- Reiniciar o volume server durante um upload e retomar os envios das partes que faltam.
- CORS: um `PUT` de outra origem funciona num navegador de verdade (Playwright), e uma origem não autorizada falha.
- `DeletePrefix` remove todos os objetos do prefixo.

**Trava**

- [ ] Todos os testes de integração do `storage` passam 3 vezes seguidas.
- [ ] Upload de 1 GB conclui e o checksum do objeto bate com o do arquivo.
- [ ] Reinício do volume server não perde nenhum objeto confirmado.
- [ ] CORS validado no navegador.

## Etapa 2: Modelo de dados e máquina de estados

**Objetivo:** o estado de cada coisa é explícito e impossível de ficar ambíguo.

**Passos**

1. Tabelas: `upload_batches`, `upload_items`, `chapters` (com `status`), `chapter_pages`.
2. Estados do item: `uploading`, `uploaded`, `queued`, `processing`, `ready`, `failed`, `cancelled`. Estados do capítulo: `draft`, `ready`, `published`, `removed`.
3. Restrições: `UNIQUE (series_id, number)` com `number numeric(8,2)`, `UNIQUE (chapter_id, position)` deferível para reordenar em lote, `UNIQUE (upload_item_id)` em capítulo para garantir idempotência.
4. Chaves de página opacas: `series/{serie}/chapters/{capitulo}/{page_id}.{ext}`.
5. Migrações com `up` e `down` testadas.

**Testes**

- Migração sobe e desce em banco vazio e em banco com dados.
- Transições inválidas são rejeitadas (por exemplo `ready` voltar para `uploading`).
- Inserir dois capítulos com o mesmo número na série falha.
- Reordenar 300 páginas numa transação mantém as posições únicas e contíguas.

**Trava**

- [ ] Migrações reversíveis, testadas no CI.
- [ ] Testes de transição e de restrição passam.
- [ ] Reordenação de 300 páginas em menos de 100 ms (medido).

## Etapa 3: API de lotes e multipart (Go)

**Objetivo:** a API orquestra o envio sem tocar em bytes.

**Passos**

1. `POST /admin/batches` cria o lote.
2. `POST /admin/batches/:id/items` registra o arquivo (nome, tamanho, tipo) e inicia o multipart; devolve `item_id`, `upload_id`, tamanho da parte e as primeiras URLs assinadas.
3. `POST /admin/batches/:id/items/:item/parts` devolve novas URLs sob demanda (renovação e retomada).
4. `GET /admin/batches/:id/items/:item/parts` lista partes já enviadas (base da retomada).
5. `POST /admin/batches/:id/items/:item/complete` recebe `[{part, etag}]`, completa o multipart, confere tamanho com `Head` e enfileira o job. Responde `202` na hora.
6. `POST .../cancel` aborta o multipart e remove o prefixo.
7. A chave nunca vem do cliente: a API a gera a partir de `batch_id` e `item_id`. Permissão `media.upload` em tudo, com limites (tamanho por arquivo, itens por lote, extensões).

**Testes**

- Unitários: validação de limites, geração de chave, permissões.
- Integração (Postgres, Redis e SeaweedFS reais): fluxo completo via HTTP com um arquivo de 200 MB.
- Retomada: interromper após metade das partes; o `GET parts` retorna as enviadas e o `complete` funciona só com as restantes.
- `complete` duas vezes é idempotente (um único job).
- Tentar `complete` com tamanho divergente falha com erro claro.
- Medir: bytes de corpo recebidos pela API durante um upload de 1 GB.

**Trava**

- [ ] Fluxo de 1 GB fecha via HTTP; a API recebe só JSON (corpo total menor que 1 MB, confirmado por log ou contador).
- [ ] Memória da API (RSS) varia menos de 50 MB durante o teste.
- [ ] `complete` idempotente e retomada funcionando.
- [ ] Latência p95 dos endpoints de controle abaixo de 200 ms.

## Etapa 4: Upload no front (multipart, fila, retomada)

**Objetivo:** enviar muitos arquivos grandes sem sobrecarregar o navegador.

**Passos**

1. Tela `/admin/series/[id]/upload` com área de arrastar e soltar (arquivos e pastas), lista de itens e progresso por arquivo e global.
2. Cliente de upload: fatia com `file.slice`, partes de 8 a 16 MB, 3 partes simultâneas, 2 arquivos simultâneos. Pool de concorrência próprio, sem criar milhares de promessas de uma vez.
3. Retentativa com backoff (3 tentativas por parte); em `403` pede novas URLs.
4. Retomada: ao recarregar a página ou reconectar, consulta as partes já enviadas e continua.
5. Pausar, cancelar e tentar de novo só os itens com erro. `beforeunload` enquanto houver envio.
6. Rejeitar já na seleção o que não for suportado (rar, 7z, tipos desconhecidos) com mensagem em português; nunca ignorar em silêncio.

**Testes**

- Unitários do pool de concorrência e do cálculo de partes (tamanho 0, 1 byte, múltiplo exato, resto).
- E2E (Playwright): enviar `big_300.cbz`, `ok_small.cbz` e `junk.cbz`; todos chegam como `uploaded`.
- E2E de rede: simular queda de conexão no meio (DevTools offline) e verificar que o envio retoma sem reenviar partes já aceitas.
- Medição: enviar 2 GB (várias fixtures) e registrar memória da aba e número de requisições simultâneas.

**Trava**

- [ ] Envio de 2 GB: crescimento de memória da aba menor que 200 MB e nunca mais de 6 requisições simultâneas.
- [ ] Queda de rede no meio termina sem duplicar nem perder partes.
- [ ] Arquivos não suportados aparecem com motivo, nenhum some.
- [ ] A interface continua responsiva durante o envio (nenhuma tarefa longa acima de 200 ms medida no DevTools).

## Etapa 5: Worker de ingestão (Go)

**Objetivo:** transformar um CBZ em capítulo rascunho, de forma segura e idempotente.

**Passos**

1. Processo separado (`cmd/worker`), imagem Docker própria, concorrência de 2 a 3, limites de CPU e memória no compose.
2. Job Asynq por item, com retentativas e backoff. Estado gravado no banco a cada fase.
3. Download em streaming para arquivo temporário (nunca carregar o zip em memória).
4. Extração com limites: nº máximo de arquivos, tamanho descompactado, razão de compressão, bloqueio de `..` e caminhos absolutos, detecção de senha.
5. Filtro de lixo (`__MACOSX`, `.DS_Store`, `Thumbs.db`, `desktop.ini`, diretórios, não imagens), **registrando cada item ignorado** com o motivo.
6. Validação por conteúdo: `image.DecodeConfig` com decoders de jpeg, png, gif, bmp, tiff e `golang.org/x/image/webp`; AVIF falha com erro explícito (ou libvips, se adotado).
7. Limite por **pixels totais** (por exemplo 100 MP) e dimensão máxima alta, não 4000x4000.
8. Ordenação natural por todos os grupos de dígitos, comparando numericamente: `001` < `001_002` < `002_001`; mais curto primeiro quando um é prefixo do outro.
9. Detectar o número do capítulo no nome do arquivo (cap, capitulo, chapter, ch, ep, aceitando decimais); ambíguo ou ausente vira aviso, não chute.
10. Gravar páginas (chave opaca, largura, altura, bytes, SHA-256, formato) e miniaturas JPEG; criar o capítulo `draft` e marcar o item `ready`. Se o capítulo já existir para esse `upload_item_id`, reutilizar (idempotência).
11. Em erro, limpar o prefixo do item e marcar `failed` com mensagem legível.

**Testes**

- Unitários: ordenação natural (todos os casos de `mixed_names.cbz` e `2` antes de `10`), detecção de número (tabela com 30 nomes reais), limites de segurança.
- Integração com cada fixture:
  - `ok_small`: 20 páginas na ordem certa;
  - `junk`: 3 itens ignorados listados;
  - `webp_avif`: WebP aceito, AVIF com erro explícito;
  - `webtoon`: aceita;
  - `corrupt`, `fake_image`, `password`, `slip`, `zipbomb`: falham isoladamente, sem afetar outros itens, sem objetos órfãos;
  - `dup_number`: dois capítulos marcados em conflito, sem renumerar.
- Idempotência: executar o mesmo job 2 vezes seguidas gera o mesmo capítulo, o mesmo número de páginas e nenhum objeto duplicado.
- Matar o worker no meio do job (`kill -9`) e confirmar que o job reexecuta e termina certo.
- Desempenho e memória com `big_300.cbz` (20 a 40 MB).

**Trava**

- [ ] Todas as fixtures produzem o resultado esperado.
- [ ] Um CBZ de 20 MB com 40 páginas processa em menos de 8 s (p95).
- [ ] Memória do worker abaixo de 512 MB por job e sem crescimento entre 50 jobs consecutivos.
- [ ] `zipbomb.cbz` rejeitado em menos de 2 s, sem estourar limite de memória.
- [ ] Idempotência e `kill -9` aprovados.
- [ ] Nenhuma falha deixa objetos órfãos (conferido listando o prefixo).

## Etapa 6: Estados em tempo real (SSE)

**Objetivo:** o usuário vê cada capítulo mudando de estado sem recarregar.

**Passos**

1. `GET /admin/batches/:id/events` (SSE) com eventos `item` e `batch`, alimentado por Redis pub/sub; ao conectar, envia o estado atual completo.
2. Reconexão automática com `Last-Event-ID` e fallback para polling se o SSE cair.
3. A lista de itens no front reflete: enviando, na fila, processando, pronto, erro, com a mensagem de erro por item.

**Testes**

- Cliente conecta tarde e recebe o estado completo.
- Derrubar a conexão SSE e confirmar a reconexão sem perder eventos.
- 20 itens mudando de estado em paralelo chegam todos na UI.

**Trava**

- [ ] Evento chega à UI em menos de 1 s após a mudança no banco (p95).
- [ ] Reconexão sem eventos perdidos.
- [ ] Sem vazamento de goroutines/conexões após 100 aberturas e fechamentos (conferido no `pprof`).

## Etapa 7: Tela de revisão com ordenação

**Objetivo:** o usuário controla a ordem e revisa 100 capítulos sem se perder.

**Passos**

1. Layout mestre-detalhe: lista de capítulos à esquerda, grade de páginas à direita.
2. Arrastar para reordenar (dnd-kit com mouse, toque e teclado), posição visível em cada miniatura, indicador de posição alterada, selo para página dupla.
3. Ações: remover e restaurar página, inverter ordem, voltar à ordem automática, mover para início ou fim, seleção múltipla.
4. Salvar a ordem num único `PUT /admin/chapters/:id/pages/order`, atômico; barra de "alterações não salvas".
5. Capítulos: editar número e título, renumerar em lote, avisos (repetido, faltando, conflito com a série).
6. Filtro **"Precisa de atenção"** e aprovação em lote dos capítulos limpos; cada capítulo na lista mostra uma tira com 4 a 5 miniaturas.
7. Grade virtualizada e miniaturas sob demanda.
8. Publicar capítulo ou lote, bloqueado enquanto houver ordem não salva.

**Testes**

- E2E (Playwright): arrastar página, salvar, recarregar e ver a ordem persistida; fazer o mesmo apenas com o teclado.
- Desfazer e descartar não alteram o servidor.
- Remover, restaurar e salvar remove só as páginas marcadas.
- Dois navegadores editando o mesmo capítulo: o segundo salvamento avisa conflito (comparação de versão).
- Desempenho com `big_300.cbz`: rolagem e arrasto.

**Trava**

- [ ] Todas as ações acima passam no E2E, incluindo a via teclado.
- [ ] Capítulo de 300 páginas: primeira renderização em menos de 1,5 s e arrasto sem tarefas longas acima de 100 ms.
- [ ] Salvar a ordem de 300 páginas em menos de 500 ms (p95).
- [ ] Teste de usabilidade: uma pessoa que não conhece o sistema reordena e publica um capítulo em menos de 2 minutos, sem ajuda.

## Etapa 8: Publicação e leitor

**Objetivo:** o que foi aprovado chega ao leitor, de forma atômica e reversível.

**Passos**

1. Publicação transacional: virar o estado dos capítulos no Postgres numa única transação; as imagens já estão no caminho final, então não há cópia a fazer.
2. Invalidar cache e atualizar `updated_at` da série (alimenta a home).
3. Leitor: usa largura e altura salvas para reservar o espaço; imagens com cache longo e `immutable`.
4. Exclusão de capítulo e de série remove também os objetos do storage.
5. Despublicar capítulo.

**Testes**

- Publicar 20 capítulos: ou todos aparecem, ou nenhum (simular falha no meio).
- O leitor mostra as páginas na ordem salva, sem salto de layout (CLS menor que 0,05).
- Excluir capítulo: objetos somem do SeaweedFS (listar o prefixo).

**Trava**

- [ ] Publicação atômica comprovada com falha injetada.
- [ ] CLS do leitor menor que 0,05 em 3 capítulos de teste (incluindo webtoon).
- [ ] Nenhum objeto órfão após excluir capítulo ou série.

## Etapa 9: Robustez, limpeza e observabilidade

**Objetivo:** operar no dia a dia sem surpresas.

**Passos**

1. Reaper: multiparts abandonados, lotes antigos (`uploading` há mais de 24 h), objetos sem referência no banco.
2. Fila de mortos visível no admin, com botão de reprocessar.
3. Logs estruturados com `batch_id`, `item_id` e `chapter_id`; métricas por etapa (duração, falhas, tamanho da fila); alertas de fila parada, disco do SeaweedFS e taxa de falha.
4. Deduplicação por checksum e aviso de capítulo idêntico já enviado.
5. Quotas e rate limit por usuário.
6. Backup do SeaweedFS e teste de restauração.

**Testes de caos**

- Matar API, worker, Redis e Postgres em momentos diferentes durante um lote; nada fica preso em estado intermediário.
- Reiniciar o SeaweedFS no meio do processamento.
- Encher o disco do volume e verificar que o sistema falha de forma clara.
- Restaurar o backup num ambiente limpo e abrir um capítulo.

**Trava**

- [ ] Todos os testes de caos terminam com o sistema recuperado sem intervenção manual (ou com um botão de reprocessar).
- [ ] Reaper remove os órfãos criados no teste.
- [ ] Alertas disparam nos cenários simulados.
- [ ] Restauração de backup comprovada.

## Etapa 10: Teste de carga final e go-live

**Objetivo:** provar o cenário real, 100 capítulos e 2 GB, antes de usar em produção.

**Cenário**

- Gerar 100 CBZs sintéticos (cerca de 20 MB cada, 40 páginas, formatos variados, 5 deles com problemas propositais).
- Enviar tudo de uma vez numa máquina comum com conexão normal.
- Revisar usando o filtro de atenção, corrigir os problemas, publicar.

**Metas finais**

| Métrica | Meta |
| --- | --- |
| Tempo total de envio (conexão de 50 Mbps) | menos de 8 min, dominado pela rede |
| Memória da aba durante o envio | crescimento menor que 200 MB |
| Memória da API (RSS) | variação menor que 50 MB |
| Bytes de imagem pela API ou pelo Next | zero |
| Tempo para processar os 100 capítulos | menos de 15 min com concorrência 3 |
| Capítulos processados com sucesso | 95 de 95 válidos; os 5 problemáticos falham com motivo claro |
| Tempo para o primeiro capítulo ficar revisável | menos de 30 s após o fim do envio dele |
| Objetos órfãos ao final | zero |
| Reenvio após derrubar a rede | só as partes faltantes |

**Trava de go-live**

- [ ] Todas as metas da tabela atingidas, com evidência anexada.
- [ ] Revisão e publicação dos 95 capítulos por uma pessoa de verdade, com tempo medido.
- [ ] Runbook escrito: como reprocessar, limpar órfãos, restaurar backup e reverter uma publicação.
- [ ] Plano de reversão: desligar o novo fluxo (flag) sem perder dados.

## Quando parar e reavaliar

- Uma trava falha duas vezes pelo mesmo motivo: pare e reveja o desenho da etapa, em vez de empilhar remendos.
- Uma meta numérica não pode ser atingida: documente o motivo, proponha outra meta e peça aprovação antes de seguir.
- Um teste está instável (passa e falha sem mudança): conserte o teste antes de continuar; teste instável não conta como verde.
- Surge um requisito novo (rar, 7z, AVIF, conversão para WebP): vira uma etapa nova depois da Etapa 10, com suas próprias travas.

## Ordem e marcos

1. **Marco A (Etapas 0 e 1):** imagens servidas e storage comprovadamente confiável.
2. **Marco B (Etapas 2 a 4):** enviar arquivos grandes de forma retomável, sem peso na API.
3. **Marco C (Etapas 5 a 7):** capítulos detectados, ordenados e revisáveis.
4. **Marco D (Etapas 8 a 10):** publicado, robusto e validado com 100 capítulos.
