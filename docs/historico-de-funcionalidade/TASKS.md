# Backlog e critérios de aceite
Todos os itens começam pendentes. Evidências devem acompanhar a marcação.

## Implementação
- [ ] Setup Vue/TS/Vite, Pinia, Tailwind, lint, testes e scripts.
- [x] Definição declarativa Murph e entidades genéricas.
- [x] Máquina de estados, clock e casos de uso.
- [ ] Telas responsivas e acessíveis conforme wireframes.
- [x] LocalStorage versionado e recuperação de falhas.
- [ ] Manifest, cache offline, atualização segura, Wake Lock e vibração.
- [ ] Relatório, gráfico e exportações.
- [ ] Build de produção e preparação de deploy.

## Aceite automatizável
- [x] AC01 Countdown de 10 segundos; tempo começa no deadline.
- [x] AC02 Cancelamento não inicia sessão.
- [x] AC03 Transições válidas; inválidas rejeitadas.
- [x] AC04 20 rounds totalizam 100/200/300 reps.
- [x] AC05 Alternância A/B preserva registros e volume.
- [x] AC06 Undo restaura contagem e parciais, inclusive round 20.
- [x] AC07 Round 21 rejeitado.
- [ ] AC08 Toque duplicado não cria dois registros.
- [ ] AC09 Recarga recupera estado.
- [ ] AC10 Fechar/reabrir recupera sessão e tempo.
- [ ] AC11 Bloqueio/suspensão não perde tempo (simulação e validação física).
- [ ] AC12 Fluxo offline em build de produção.
- [ ] AC13 Instalação no celular e tablet (manual).
- [ ] AC14 Atualização não interrompe sessão ativa.
- [ ] AC15 Falha de LocalStorage gera aviso e preserva estado em memória.
- [ ] AC16 Legibilidade ao sol (manual).
- [ ] AC17 Operação com uma mão (manual).
- [ ] AC18 Retrato/paisagem sem rolagem na execução (manual e E2E).
- [ ] AC19 Feedback visual e tátil quando disponível (manual e E2E).
- [x] AC20 Relatório consistente com registros.
- [x] AC21 JSON e CSV válidos e coerentes.

## Testes complementares
- [x] Relógio retrocede; não produzir duração negativa silenciosamente.
- [ ] Abandono/reinício exige confirmação; sessão concluída congela tempo.
- [x] Recuperação após falha entre salvar resultado e remover sessão ativa.
- [ ] Verificar concorrência entre abas e ausência de dependências externas offline.

## Cronograma proposto
15/12 especificação; 16/12 core e UI; 17/12 persistência/PWA/relatório; 18/12 homologação e deploy autorizado; 19/12 uso real. Se houver atraso, priorizar contagem, cronômetro, recuperação e offline; não declarar MVP completo sem os demais aceites.

## Evidências de execução

Ambiente mise com Node.js v26.15.0 e npm 11.21.3.

| Comando | Resultado |
| --- | --- |
| `mise exec -- npm run test` | 12 testes unitários aprovados. Cobrem definição e volume, transições, contagem regressiva, retomada com tempo decorrido, estratégias, desfazer, limites, falhas de escrita, conclusão, relatório e formatos de exportação. |
| `mise exec -- npm install` e tentativa de gerar o lockfile | Falharam com `EAI_AGAIN registry.npmjs.org`; dependências e lockfile indisponíveis no ambiente. |
| `mise exec -- npm run lint` | Saída 127. Executável `eslint` indisponível. |
| `mise exec -- npm run typecheck` | Saída 127. Executável `vue-tsc` indisponível. |
| `mise exec -- npm run test:e2e` | Saída 127. Executável `playwright` indisponível. Os cenários estão em `tests/e2e/murph.spec.ts`. |
| `mise exec -- npm run build` | Saída 127. Executável `vite` indisponível. |

AC08, AC09 e AC10 têm cobertura das regras ou do repositório nos testes unitários. O fluxo de navegador continua pendente. AC20 e AC21 foram comprovados na derivação e serialização dos dados. O fluxo de download pelo navegador continua pendente. A homologação física permanece em aberto.
