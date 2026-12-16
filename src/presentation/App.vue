<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { completedReps, exerciseTotals, type WorkoutDefinition } from '../domain/model.ts';
import { elapsed, type WorkoutCommand } from '../domain/session.ts';
import { requestWakeLock, vibrate } from '../infrastructure/device.ts';
import { connectPwa } from '../infrastructure/pwa.ts';
import { ACTIVE_KEY, RESULT_KEY, SETTINGS_KEY, withWorkoutLock, type LocalSessionRepository } from '../infrastructure/storage.ts';
import { exerciseLabels, formatTime, stageLabels } from './format.ts';
import type { WorkoutStore } from './store.ts';
import WorkoutSummary from './WorkoutSummary.vue';

const { store, definition, repository } = defineProps<{
  store: WorkoutStore;
  definition: WorkoutDefinition;
  repository: LocalSessionRepository;
}>();
const pwa = connectPwa();
const initialRounds = definition.stages.find((item) => item.type === 'rounds');
const selectedStrategy = ref(initialRounds?.defaultStrategyId ?? null);
const startImmediately = ref(false);
const showReport = ref(true);
const activeSession = computed(() => store.active ? store.session : null);
const stage = computed(() => activeSession.value?.definitionSnapshot.stages[activeSession.value.currentStageIndex]);
const stageResult = computed(() => activeSession.value?.stageResults[activeSession.value.currentStageIndex]);
const currentStageTitle = computed(() => stage.value ? stageLabels[stage.value.id] ?? stage.value.id : '');
const rounds = computed(() => stageResult.value?.rounds ?? []);
const roundsStage = computed(() => stage.value?.type === 'rounds' ? stage.value : null);
const plan = computed(() => roundsStage.value?.strategies.find(({ id }) => id === activeSession.value?.currentStrategyId));
const nextPlanId = computed(() => activeSession.value?.pendingStrategyId ?? plan.value?.id);
const totals = computed(() => roundsStage.value ? completedReps(roundsStage.value, rounds.value) : {});
const target = computed(() => plan.value ? exerciseTotals(plan.value) : {});
const stageTime = computed(() => formatTime(elapsed(stageResult.value?.startedAt ?? null, store.now)));
const totalTime = computed(() => formatTime(elapsed(activeSession.value?.startedAt ?? null, store.now)));
const remaining = computed(() => Math.max(0, (activeSession.value?.countdownEndsAt ?? 0) - store.now));
const countdown = computed(() => formatTime(Math.ceil(remaining.value / 1000) * 1000));
const canUndoFinal = computed(() => {
  const session = activeSession.value;
  return Boolean(session && session.definitionSnapshot.stages[session.currentStageIndex - 1]?.type === 'rounds');
});
const theme = ref<'light' | 'dark'>('dark');
const settingsIssue = ref(false);
const confirmDialog = ref<HTMLDialogElement>();
const workoutMenu = ref<HTMLDetailsElement>();
const confirmation = ref<'restart' | 'abandon' | 'update'>('abandon');
const feedback = ref('');
const updating = ref(false);
const ready = ref(false);
const disabled = computed(() => !ready.value || store.busy || store.blocked || updating.value);
const distance = new Intl.NumberFormat('pt-BR');
let previousTap = -Infinity;
let timer: number | undefined;
let sentinel: WakeLockSentinel | null = null;
let requestingWakeLock = false;

function loadTheme() {
  const preferred = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const saved: unknown = raw ? JSON.parse(raw) : null;
    theme.value = saved && typeof saved === 'object' && 'theme' in saved &&
      (saved.theme === 'light' || saved.theme === 'dark') ? saved.theme : preferred;
  } catch {
    theme.value = preferred;
  }
}

function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light';
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ theme: theme.value }));
    settingsIssue.value = false;
  } catch {
    settingsIssue.value = true;
  }
}

watch(theme, (value) => { document.documentElement.dataset.theme = value; }, { immediate: true });

async function syncWakeLock() {
  if (!store.active || document.hidden) {
    await sentinel?.release();
    sentinel = null;
    return;
  }
  if ((sentinel && !sentinel.released) || requestingWakeLock) return;
  requestingWakeLock = true;
  const next = await requestWakeLock();
  requestingWakeLock = false;
  if (!store.active || document.hidden) await next?.release();
  else sentinel = next;
}

watch(() => store.active, () => void syncWakeLock());
watch(() => store.session?.status, (status, previous) => {
  if (status === 'completed') showReport.value = true;
  if (status === 'running' && previous === 'countdown') vibrate(120);
});

async function tick() {
  await store.tick();
}

function visibilityChanged() {
  if (!document.hidden) {
    void tick();
    void syncWakeLock();
  }
}

function storageChanged(event: StorageEvent) {
  if (event.key !== null && event.key !== ACTIVE_KEY && event.key !== RESULT_KEY) return;
  try {
    if (!repository.isUnchanged()) store.conflict();
  } catch {
    store.conflict();
  }
}

function preventLostChanges(event: BeforeUnloadEvent) {
  if (store.dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
}

onMounted(async () => {
  loadTheme();
  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('storage', storageChanged);
  window.addEventListener('beforeunload', preventLostChanges);
  await store.recover();
  ready.value = true;
  timer = window.setInterval(() => void tick(), 200);
});

onUnmounted(() => {
  if (timer !== undefined) window.clearInterval(timer);
  document.removeEventListener('visibilitychange', visibilityChanged);
  window.removeEventListener('storage', storageChanged);
  window.removeEventListener('beforeunload', preventLostChanges);
  void sentinel?.release();
});

async function submit(command: WorkoutCommand, message: string, pulse = 35) {
  if (disabled.value || store.clockRegressed) return;
  if (await store.dispatch(command)) {
    feedback.value = message;
    if (pulse) vibrate(pulse);
  }
}

async function startWorkout() {
  if (disabled.value || store.dirty) return;
  const immediate = startImmediately.value;
  if (immediate) previousTap = performance.now();
  if (await store.start(selectedStrategy.value, { immediate })) {
    startImmediately.value = false;
    if (immediate) vibrate(120);
  }
}

function primaryAction() {
  if (disabled.value || store.clockRegressed || !activeSession.value) return;
  const time = performance.now();
  if (time - previousTap < 650) return;
  previousTap = time;
  const stageIndex = activeSession.value.currentStageIndex;
  if (activeSession.value.status === 'countdown') {
    void submit({ type: 'cancel' }, 'Contagem cancelada.', 0);
  } else if (roundsStage.value) {
    const roundIndex = rounds.value.length + 1;
    void submit({ type: 'finish-round', stageIndex, roundIndex }, 'Round ' + roundIndex + ' registrado.');
  } else if (stage.value?.type === 'distance') {
    void submit({ type: 'finish-distance', stageIndex }, currentStageTitle.value + ' concluída.');
  }
}

function undoRound() {
  const time = performance.now();
  if (time - previousTap < 650) return;
  previousTap = time;
  void submit({ type: 'undo-round' }, 'Último round desfeito.');
}

function selectPending(strategyId: string) {
  if (strategyId !== nextPlanId.value) {
    void submit({ type: 'select-strategy', strategyId, target: 'pending' }, 'Plano do round seguinte atualizado.', 0);
  }
}

function ask(action: typeof confirmation.value) {
  confirmation.value = action;
  if (workoutMenu.value) workoutMenu.value.open = false;
  void nextTick(() => confirmDialog.value?.showModal());
}

async function confirmAction() {
  confirmDialog.value?.close();
  if (disabled.value) return;
  if (confirmation.value === 'restart') {
    await store.start(activeSession.value?.currentStrategyId ?? selectedStrategy.value, { confirmed: true });
  } else if (confirmation.value === 'abandon') {
    await submit({ type: 'abandon', confirmed: true }, 'Treino abandonado.', 0);
    showReport.value = false;
  } else {
    updating.value = true;
    let applied = false;
    try {
      applied = await withWorkoutLock(() =>
        !store.active && !store.dirty && repository.isUnchanged() && !localStorage.getItem(ACTIVE_KEY) && pwa.apply());
    } catch {
      applied = false;
    }
    if (!applied) {
      updating.value = false;
      feedback.value = 'Não foi possível aplicar a atualização agora.';
    }
  }
}
</script>

<template>
  <div class="app-shell" :class="{ 'is-active': store.active }">
    <header class="topbar">
      <div class="brand"><span class="brand-mark" aria-hidden="true">W</span><span>WOD Tracker</span></div>
      <div class="topbar-actions">
        <span v-if="pwa.offlineReady.value" class="offline"><i aria-hidden="true"></i> <span>Pronto offline</span></span>
        <button class="icon-button" type="button" :aria-label="theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'" @click="toggleTheme">{{ theme === 'dark' ? '☀' : '☾' }}</button>
        <details v-if="store.active" ref="workoutMenu" class="workout-menu">
          <summary class="icon-button" aria-label="Opções do treino">⋯</summary>
          <div class="panel menu-options">
            <button :disabled="disabled" @click="ask('restart')">Reiniciar treino</button>
            <button :disabled="disabled" @click="ask('abandon')">Abandonar treino</button>
          </div>
        </details>
      </div>
    </header>

    <div v-if="store.issue || store.clockRegressed || settingsIssue || pwa.failed.value" class="notice panel" role="alert">
      <span v-if="store.issue === 'read'">Não foi possível ler os dados salvos. Os dados foram preservados.</span>
      <span v-if="store.issue === 'conflict'">O treino mudou em outra aba. Continue na outra aba ou recarregue após fechar a outra.</span>
      <span v-if="store.issue === 'write'">Falha ao salvar. As últimas alterações estão apenas nesta aba.</span>
      <button v-if="store.issue === 'write'" :disabled="store.busy" @click="store.retry()">Tentar salvar</button>
      <span v-if="store.clockRegressed">O relógio do dispositivo retrocedeu. Confira a hora antes de continuar.</span>
      <span v-if="settingsIssue">O tema foi aplicado nesta aba. A preferência não pôde ser salva.</span>
      <span v-if="pwa.failed.value">O navegador não conseguiu preparar o uso offline.</span>
    </div>

    <main>
      <p v-if="!ready" class="muted">Carregando treino…</p>

      <section v-else-if="activeSession?.status === 'countdown'" class="execution countdown" aria-labelledby="countdown-title">
        <div class="execution-head"><p class="eyebrow">Prepare-se</p><h1 id="countdown-title">{{ definition.name }}</h1></div>
        <div class="timer-block">
          <p class="hero-time tabular-nums" role="timer">{{ countdown }}</p>
          <p class="muted">{{ currentStageTitle }} · {{ stage?.type === 'distance' ? distance.format(stage.distanceMeters) + ' m' : '' }}</p>
        </div>
        <div class="execution-actions"><button class="button primary" :disabled="disabled || store.clockRegressed" @click="primaryAction">Cancelar</button></div>
      </section>

      <section v-else-if="activeSession && stage?.type === 'distance'" class="execution run" aria-labelledby="run-title">
        <div class="execution-head">
          <p class="eyebrow">Etapa {{ activeSession.currentStageIndex + 1 }} de {{ activeSession.definitionSnapshot.stages.length }}</p>
          <h1 id="run-title">{{ currentStageTitle }}</h1>
          <p class="muted">{{ distance.format(stage.distanceMeters) }} metros</p>
        </div>
        <div class="timer-block">
          <p class="eyebrow">Tempo total</p>
          <p class="hero-time tabular-nums" role="timer" data-testid="total-time">{{ totalTime }}</p>
          <p class="muted">Tempo da etapa <strong class="tabular-nums">{{ stageTime }}</strong></p>
        </div>
        <div class="execution-actions">
          <button class="button primary" :disabled="disabled || store.clockRegressed" @click="primaryAction">{{ activeSession.currentStageIndex + 1 === activeSession.definitionSnapshot.stages.length ? 'Finalizar treino' : 'Concluir corrida' }}</button>
          <button v-if="canUndoFinal" class="button quiet" :disabled="disabled || store.clockRegressed" @click="undoRound">Desfazer último round</button>
        </div>
      </section>

      <section v-else-if="activeSession && roundsStage" class="execution rounds" aria-labelledby="rounds-title">
        <div class="round-progress">
          <div class="round-timers">
            <span class="eyebrow">Etapa {{ activeSession.currentStageIndex + 1 }} de {{ activeSession.definitionSnapshot.stages.length }}</span>
            <span class="timer-pair">Total <strong class="tabular-nums" data-testid="total-time">{{ totalTime }}</strong> · Etapa <strong class="tabular-nums">{{ stageTime }}</strong></span>
          </div>
          <h1 id="rounds-title" class="round-count tabular-nums">{{ rounds.length }} <span>/ {{ roundsStage.targetRounds }}</span></h1>
          <p class="round-meta muted">{{ roundsStage.targetRounds - rounds.length }} restantes<span v-if="rounds.length"> · Último {{ formatTime(rounds[rounds.length - 1].endedAt - rounds[rounds.length - 1].startedAt) }}</span></p>
          <ol class="round-grid" aria-label="Progresso dos rounds">
            <li v-for="number in roundsStage.targetRounds" :key="number" :class="{ done: number <= rounds.length, current: number === rounds.length + 1 }"
                :aria-label="'Round ' + number + (number <= rounds.length ? ' concluído' : number === rounds.length + 1 ? ' atual' : ' pendente')">
              <span aria-hidden="true">{{ number <= rounds.length ? '✓' : number }}</span>
            </li>
          </ol>
          <dl class="rep-totals">
            <div v-for="(reps, id) in target" :key="id"><dt>{{ exerciseLabels[id] ?? id }}</dt><dd>{{ totals[id] ?? 0 }}<span>/{{ reps * roundsStage.targetRounds }}</span></dd></div>
          </dl>
        </div>
        <div class="round-plan">
          <fieldset class="plan-choice" :disabled="disabled || store.clockRegressed">
            <legend>Round {{ rounds.length + 1 }} · Escolha o plano antes de começar</legend>
            <div class="segmented">
              <button v-for="item in roundsStage.strategies" :key="item.id" type="button" :aria-pressed="plan?.id === item.id"
                @click="submit({ type: 'select-strategy', strategyId: item.id, target: 'current' }, item.name + ' selecionado.', 0)">{{ item.name }}</button>
            </div>
          </fieldset>
          <ol v-if="plan" class="exercise-list" :aria-label="plan.name + ', ordem dos exercícios'">
            <li v-for="(exercise, index) in plan.exercises" :key="index"><strong>{{ exercise.reps }}</strong> {{ exerciseLabels[exercise.exerciseId] ?? exercise.exerciseId }}</li>
          </ol>
          <div v-if="rounds.length + 1 < roundsStage.targetRounds" class="pending-plan">
            <div>
              <strong id="next-round-plan-label">Plano do próximo round</strong>
              <p id="next-round-plan-hint">Se o round atual já começou</p>
            </div>
            <div class="segmented" role="group" aria-labelledby="next-round-plan-label" aria-describedby="next-round-plan-hint">
              <button v-for="item in roundsStage.strategies" :key="item.id" type="button" :aria-pressed="nextPlanId === item.id"
                :disabled="disabled || store.clockRegressed" @click="selectPending(item.id)">{{ item.name }}</button>
            </div>
          </div>
        </div>
        <div class="execution-actions">
          <button class="button primary" :disabled="disabled || store.clockRegressed" @click="primaryAction">Concluir round</button>
          <button class="button quiet" :disabled="disabled || store.clockRegressed || !rounds.length" @click="undoRound">Desfazer último round</button>
        </div>
      </section>

      <WorkoutSummary v-else-if="store.lastResult && showReport" :result="store.lastResult" :can-start="!disabled && !store.dirty" @new-workout="showReport = false" />

      <section v-else class="selection" aria-labelledby="selection-title">
        <div><p class="eyebrow accent">Treino disponível</p><h1 id="selection-title">{{ definition.name }}</h1></div>
        <div class="panel workout-card">
          <p class="eyebrow">Por tempo · Peso corporal</p>
          <ol class="workout-stages">
            <li v-for="(item, index) in definition.stages" :key="item.id">
              <span class="stage-number">{{ index + 1 }}</span>
              <span>{{ stageLabels[item.id] ?? item.id }}</span>
              <strong>{{ item.type === 'distance' ? distance.format(item.distanceMeters) + ' m' : item.targetRounds + ' rounds' }}</strong>
            </li>
          </ol>
        </div>
        <fieldset v-if="initialRounds" class="plan-choice">
          <legend>Estratégia inicial</legend>
          <div class="segmented">
            <button v-for="item in initialRounds.strategies" :key="item.id" :aria-pressed="selectedStrategy === item.id" @click="selectedStrategy = item.id">{{ item.name }}</button>
          </div>
          <p class="muted initial-plan">{{ initialRounds.strategies.find(({ id }) => id === selectedStrategy)?.exercises.map(({ exerciseId, reps }) => reps + ' ' + (exerciseLabels[exerciseId] ?? exerciseId).toLowerCase()).join(' · ') }}</p>
        </fieldset>
        <label class="start-option">
          <input v-model="startImmediately" type="checkbox" :disabled="disabled || store.dirty" />
          <span>Iniciar imediatamente</span>
        </label>
        <button class="button primary" :disabled="disabled || store.dirty" @click="startWorkout">Iniciar Murph</button>
        <button v-if="store.lastResult" class="button quiet" @click="showReport = true">Ver último resultado</button>
      </section>

      <button v-if="pwa.updateReady.value && !store.active" class="button secondary-button update-button" :disabled="disabled || store.dirty" @click="ask('update')">Atualizar aplicativo</button>
      <p class="sr-only" role="status">{{ feedback }}</p>
      <p v-if="feedback && !store.active && feedback.startsWith('Não foi possível aplicar')" class="notice" role="status">{{ feedback }}</p>
    </main>

    <dialog ref="confirmDialog" class="panel">
      <h2>{{ confirmation === 'restart' ? 'Reiniciar treino?' : confirmation === 'abandon' ? 'Abandonar treino?' : 'Atualizar aplicativo?' }}</h2>
      <p>{{ confirmation === 'restart' ? 'O progresso atual será descartado e a contagem regressiva recomeçará.' : confirmation === 'abandon' ? 'O progresso deste treino será descartado.' : 'O aplicativo será recarregado para aplicar a nova versão.' }}</p>
      <div class="dialog-actions">
        <form method="dialog"><button autofocus class="button secondary-button">Cancelar</button></form>
        <button class="button confirm-button" @click="confirmAction">Confirmar</button>
      </div>
    </dialog>
  </div>
</template>
