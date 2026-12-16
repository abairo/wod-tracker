# Arquitetura
## Stack proposta
Vue 3, TypeScript strict, Vite, Pinia, Tailwind CSS, vite-plugin-pwa, Vitest, Playwright, ESLint e Prettier. Docker com Nginx para servir produção em container. Cloudflare Pages é uma opção de hospedagem estática.

## Camadas
- `src/domain/`: entidades, value objects, regras, interfaces de repositório; sem Vue ou APIs de navegador.
- `src/application/use-cases/`: iniciar, cancelar countdown, avançar etapa, concluir/desfazer round, selecionar estratégia, finalizar, abandonar, recuperar, exportar.
- `src/infrastructure/`: LocalStorage, clock, Wake Lock, vibração, exportação.
- `src/presentation/`: views, componentes, composables, stores Pinia; sem duplicar regras.
- `src/data/workouts/murph.json`: definição declarativa.
- `tests/unit/`, `tests/e2e/`.
Dependências apontam para dentro; composição em main.ts. Injetar clock e repositório para testes determinísticos.

## Modelo
WorkoutDefinition(id, name, version, type, stages); WorkoutStage como união discriminada distance/rounds; Strategy(id, name, exercises); ExercisePrescription(exerciseId, reps ou distanceMeters); WorkoutSession(id, definitionSnapshot, status, countdownEndsAt, startedAt, endedAt, currentStageIndex, stageResults, currentStrategyId); StageResult(stageId, startedAt, endedAt, rounds); RoundResult(index, strategyId, startedAt, endedAt). Durações e totais derivados. Validar definições e equivalência de volume entre estratégias.

## Definição Murph
```json
{"id":"murph","version":1,"name":"Murph","type":"for_time","stages":[{"id":"initial_run","type":"distance","exerciseId":"run","distanceMeters":1609},{"id":"bodyweight_rounds","type":"rounds","targetRounds":20,"defaultStrategyId":"plan_a","strategies":[{"id":"plan_a","name":"Plano A","exercises":[{"exerciseId":"pull_up","reps":5},{"exerciseId":"push_up","reps":10},{"exerciseId":"air_squat","reps":15}]},{"id":"plan_b","name":"Plano B","exercises":[{"exerciseId":"pull_up","reps":5},{"exerciseId":"push_up","reps":5},{"exerciseId":"air_squat","reps":15},{"exerciseId":"push_up","reps":5}]}]},{"id":"final_run","type":"distance","exerciseId":"run","distanceMeters":1609}]}
```

## Estados
```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> COUNTDOWN
    IDLE --> RUNNING: início imediato
    COUNTDOWN --> IDLE: cancelar
    COUNTDOWN --> RUNNING: prazo atingido
    RUNNING --> RUNNING: round ou próxima etapa
    RUNNING --> COMPLETED: última etapa concluída
    RUNNING --> ABORTED: abandono confirmado
```
A etapa atual é um índice, não um estado específico do Murph. Transições inválidas não alteram sessão.

## Tempo
Clock injetável; timestamps epoch em milissegundos. Countdown usa deadline persistido; ao recuperar após deadline, startedAt = deadline. Tempo total = (endedAt ?? now) - startedAt. setInterval apenas renderiza. Descansos e transições incluídos. Mudanças no relógio podem afetar resultados; detectar regressões, alertar e impedir durações negativas. Testar suspensão e recarga. Corridas são confirmadas manualmente.

No início imediato, o deadline coincide com o horário de início e a sessão já é gravada em `RUNNING`, com a primeira etapa aberta nesse mesmo instante. Esse fluxo usa o mesmo esquema persistido das sessões com contagem regressiva.

## Persistência
Chaves `wod-tracker:active-session`, `wod-tracker:last-result`, `wod-tracker:settings`. Envelope com schemaVersion. Repositório save/findActive/remove e leitura/escrita de último resultado. Validar JSON e versão; preservar dados inválidos para recuperação, não apagar silenciosamente. Salvar snapshot após cada mutação. Na conclusão, gravar resultado antes de remover sessão ativa; recuperação deve reconhecer conclusão duplicada pelo ID. Falha de escrita deve ser visível. Bloquear edição concorrente em outra aba quando detectada; não prometer sincronização entre dispositivos. LocalStorage pode ser apagado pelo navegador.

## PWA
Manifest, ícones, cache de app shell e assets locais. Sem CDN em runtime. Atualização por confirmação fora de sessão ativa. Wake Lock e vibração são melhorias progressivas. Testar offline após cache completo, em HTTPS e em build de produção.

## Container de produção

O Dockerfile compila com Node 24 e `npm ci` a partir do lockfile. A imagem final copia `dist/` para o Nginx sem privilégios na porta 8080. Os arquivos do Vite em `/assets/` têm cache imutável. O HTML, o manifesto e o service worker são revalidados pelo navegador para detectar atualizações. Em produção, o HTTPS termina no proxy reverso.

O Compose conecta o app a uma rede Docker externa, compartilhada com o `cloudflared` existente. O túnel encaminha requisições a `http://wod-tracker:8080` nessa rede. O serviço usa `restart: unless-stopped` para voltar quando o Docker inicia, salvo se tiver sido parado manualmente.

## Exportação
JSON: snapshot completo versionado. CSV UTF-8 com cabeçalho session_id,stage_id,round_index,strategy_id,started_at,ended_at,duration_ms; timestamps ISO 8601 UTC. Relatório derivado dos registros; não duplicar totais. 

## Decisões da implementação

- Os testes unitários usam `node:test` com TypeScript nativo e clock falso. Isso substitui o Vitest da stack proposta e permite executar a suíte de regras sem instalar dependências.
- A UI apresenta duas escolhas na tela de rounds. O atleta usa os botões de plano antes de iniciar os exercícios do round exibido. Se já começou, usa os botões em **Plano do próximo round** para reservar o plano seguinte. Esses botões substituem o menu nativo de seleção que abria e fechava no Firefox instalado. A sessão persiste `pendingStrategyId` e o promove ao concluir o round. Desfazer reabre o round com o plano registrado nele e limpa a seleção pendente.
- As parciais começam na transição da corrida ou no encerramento do round anterior. Quando o round 20 é desfeito, o tempo já decorrido permanece no total, e a parcial do round reaberto começa no encerramento do 19.
- Os comandos de conclusão são vinculados à etapa e ao índice de round exibidos. A UI agrupa toques de conclusão e desfazer em uma janela de 650 ms, incluindo a troca de tela após o round 20. O repositório detecta valores alterados em outra aba antes de cada gravação. Em navegadores com Web Locks, as operações são serializadas entre abas.
- Uma falha de escrita mantém o progresso em memória e expõe uma ação para tentar salvar novamente. Na conclusão, o resultado continua disponível para exportação nesse intervalo. A atualização da PWA aguarda confirmação, exige ausência de sessão ativa persistida ou em memória e recarrega a aba que confirmou. O cache inicial e as atualizações são gerados por Workbox.
