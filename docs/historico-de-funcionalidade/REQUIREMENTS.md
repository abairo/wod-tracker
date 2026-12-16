# WOD Tracker — Requisitos v1.0
Release alvo v0.1.0, homologação 18/12/2026, uso no Murph 19/12/2026.

## Escopo
Domínio genérico, MVP Murph, LocalStorage, contagem regressiva de 10 segundos, interface pt-BR, código em inglês, sem backend, autenticação ou telemetria. Smartphone, tablet e desktop.

## Requisitos funcionais
| ID | Requisito |
|---|---|
| RF01 | Selecionar treino predefinido. |
| RF02 | Selecionar estratégia inicial. |
| RF03 | Contagem regressiva de 10 segundos. |
| RF04 | Cancelar contagem regressiva. |
| RF05 | Registrar tempo total. |
| RF06 | Controlar etapas sequenciais. |
| RF07 | Concluir round com um toque. |
| RF08 | Exibir rounds concluídos e restantes. |
| RF09 | Exibir repetições acumuladas por exercício. |
| RF10 | Exibir tempo da etapa atual. |
| RF11 | Registrar duração individual de cada round. |
| RF12 | Desfazer último round, inclusive após transição para corrida final. |
| RF13 | Alternar estratégias entre rounds. |
| RF14 | Registrar estratégia de cada round. |
| RF15 | Persistir alterações imediatamente. |
| RF16 | Recuperar sessão após fechamento ou recarga. |
| RF17 | Exibir relatório final. |
| RF18 | Exportar JSON completo e CSV de rounds. |
| RF19 | Abandonar ou reiniciar mediante confirmação. |
| RF20 | Impedir nova sessão simultânea sem confirmação. |
| RF21 | Oferecer a opção de iniciar imediatamente na seleção do treino. |

## Regras de negócio
- RN01–02: por padrão, o cronômetro começa ao término da contagem regressiva de 10 segundos. Com a opção **Iniciar imediatamente**, a primeira etapa e o cronômetro começam ao tocar em **Iniciar Murph**. A escolha vale para esse início. O reinício confirmado segue a contagem regressiva padrão.
- RN03–05: descansos e transições contam; etapas seguem ordem declarada; limite de rounds obrigatório.
- RN06–08: desfazer remove registro e parcial; estratégia não modifica registros anteriores; cada round registra estratégia e timestamps.
- RN09–11: fechar app não pausa; concluir congela tempo; uma sessão ativa por vez.
- RN12–13: sessão guarda snapshot da definição; totais derivados dos registros.
- Murph: corrida manualmente confirmada de 1609 m, 20 rounds, corrida final de 1609 m. Sem GPS. Total 100 pull-ups, 200 push-ups, 300 air squats.
- Plano A: 5 pull-ups, 10 push-ups, 15 air squats. Plano B: 5 pull-ups, 5 push-ups, 15 air squats, 5 push-ups. Ambos equivalentes em volume.
- Estratégia selecionada entre rounds vale para o round seguinte; seleção durante um round não reclassifica esse round. Exibir estratégia atual e pendente. Como não há botão de início por round, a fronteira de seleção deve ser explícita na UI: após concluir, o próximo plano pode ser escolhido antes de iniciar os exercícios; o atleta confirma a escolha por seleção, sem toque adicional obrigatório. Tempo continua correndo.
- Desfazer round 20 antes de concluir a corrida final retorna à etapa de rounds, remove a transição e recalcula a parcial a partir do round anterior; não permitir desfazer após conclusão definitiva no MVP.

## Requisitos não funcionais
| ID | Requisito |
|---|---|
| RNF01 | Offline após cache inicial confirmado. |
| RNF02 | Instalável em navegadores compatíveis. |
| RNF03 | Retrato e paisagem responsivos. |
| RNF04 | Temas claro e escuro. |
| RNF05 | Alto contraste sob luz solar. |
| RNF06 | Ação principal com altura mínima de 80 CSS px. |
| RNF07 | Sem rolagem na execução nos dispositivos homologados. |
| RNF08 | Feedback visual imediato. |
| RNF09 | Vibração quando suportada. |
| RNF10 | Wake Lock quando disponível; readquirir ao voltar à tela. |
| RNF11 | Cronômetro independente da renderização. |
| RNF12 | Proteção contra toque duplicado. |
| RNF13 | Persistência sem servidor. |
| RNF14 | Não ativar atualização que interrompa treino ativo. |
| RNF15 | HTTPS. |
| RNF16 | Sem rastreadores ou telemetria. |
| RNF17 | Domínio independente do Vue. |
| RNF18 | Código e modelos em inglês. |
| RNF19 | Testes das regras críticas. |
| RNF20 | Falhas de persistência visíveis, sem alegar salvamento inexistente. |
| RNF21 | Disponibilizar o build de produção em imagem Docker para execução como container. |

## Telas
1. Seleção: plano inicial e opção **Iniciar imediatamente**, desmarcada por padrão. [Wireframe de referência](../wireframes/01-workout-selection.svg).
2. Contagem regressiva cancelável: [wireframe](../wireframes/02-countdown.svg).
3. Corrida inicial: tempo total e etapa, confirmação manual: [wireframe](../wireframes/03-initial-run.svg).
4. Rounds: grade 20, atual/restantes, estratégia, repetições, parcial, ação grande e desfazer separado: [wireframe](../wireframes/04-rounds.svg).
5. Corrida final: tempo total e etapa, finalizar e opção de desfazer último round: [wireframe](../wireframes/05-final-run.svg).
6. Relatório: total, etapas, média, mínimo, máximo, gráfico de rounds, distribuição por estratégia, exportações: [wireframe](../wireframes/06-workout-summary.svg).

## Fora do MVP
Histórico completo, edição de treinos, AMRAP, EMOM, Tabata, comparação, sincronização, smartwatch, importação e internacionalização. Critérios de aceite em TASKS.md.
