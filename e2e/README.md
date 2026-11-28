# E2E — Etapa 7 (Tela de revisão com ordenação)

Testes Playwright **versionados e gated**: não rodam no `next build` nem no
`go test`. Exigem Playwright instalado e a stack de desenvolvimento no ar
(API Go + Postgres + storage + Next em `http://localhost:3000`).

## Pré-requisitos

- Node 18+.
- Stack rodando (API, banco com migrações aplicadas, storage e front).
- Uma série com capítulos já processados (`state = ready`), com páginas.

## Como rodar

```bash
# 1. Instalar o navegador do Playwright (uma vez)
npx playwright install

# 2. Apontar para a stack e informar a série/capítulo de teste
export E2E_BASE_URL=http://localhost:3000
export E2E_SERIES_ID=<uuid-da-serie>
export E2E_CHAPTER_ID=<uuid-do-capitulo>   # opcional

# 3. Executar
npx playwright test -c e2e/playwright.config.ts
```

Sem `E2E_SERIES_ID` os testes são **pulados** (skip) automaticamente — daí o
caráter "gated".

## Cenários cobertos

- Arrastar página, salvar, recarregar e confirmar a ordem persistida.
- Reordenar **apenas pelo teclado** (Espaço + setas).
- **Descartar** não altera o servidor.
- **Remover**, **restaurar** e salvar remove só as páginas marcadas.
- **Conflito de versão**: dois navegadores no mesmo capítulo — o segundo
  salvamento recebe `409`.

## Observações

- Os seletores assumem o layout mestre-detalhe da tela
  `/admin/series/[id]/review` (lista `ul.grid > li` com o selo de posição
  `.tabular-nums`).
- A suíte de desempenho da trava (300 páginas < 1,5 s / arrasto < 100 ms) é
  medida manualmente com a fixture `big_300.cbz` e não faz parte deste gate
  automatizado.
- O teste de usabilidade (pessoa real, < 2 min) é manual e registrado no PR.