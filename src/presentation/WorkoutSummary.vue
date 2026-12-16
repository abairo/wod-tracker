<script setup lang="ts">
import { computed } from 'vue';
import { buildReport, exportRounds } from '../application/use-cases/report.ts';
import type { WorkoutSession } from '../domain/model.ts';
import { download } from '../infrastructure/device.ts';
import { sessionEnvelope } from '../infrastructure/storage.ts';
import { formatTime, stageLabels } from './format.ts';

const props = defineProps<{ result: WorkoutSession; canStart: boolean }>();
const emit = defineEmits<{ newWorkout: [] }>();
const report = computed(() => buildReport(props.result));

function exportJson() {
  download('murph-' + props.result.id + '.json', sessionEnvelope(props.result), 'application/json;charset=utf-8');
}

function exportCsv() {
  download('murph-' + props.result.id + '.csv', exportRounds(props.result), 'text/csv;charset=utf-8');
}
</script>

<template>
  <section class="summary" aria-labelledby="summary-title">
    <div class="summary-hero">
      <p class="eyebrow accent">{{ result.definitionSnapshot.name }}</p>
      <h1 id="summary-title">Treino concluído</h1>
      <p class="hero-time tabular-nums" data-testid="summary-total">{{ formatTime(report.total) }}</p>
      <p class="muted">Tempo total</p>
    </div>

    <dl class="split-list panel">
      <div v-for="stage in report.stages" :key="stage.stageId">
        <dt>{{ stageLabels[stage.stageId] ?? stage.stageId }}</dt>
        <dd>{{ formatTime(stage.duration) }}</dd>
      </div>
    </dl>

    <div class="metrics">
      <div class="panel"><span>Média</span><strong>{{ formatTime(report.average) }}</strong></div>
      <div class="panel"><span>Mais rápido</span><strong>{{ formatTime(report.fastest) }}</strong></div>
      <div class="panel"><span>Mais lento</span><strong>{{ formatTime(report.slowest) }}</strong></div>
    </div>

    <figure class="panel chart-panel">
      <figcaption>Tempo por round</figcaption>
      <ol class="chart">
        <li v-for="(round, index) in report.rounds" :key="index" :aria-label="'Round ' + round.index + ', ' + formatTime(round.duration) + ', ' + round.strategy">
          <span class="chart-bar" aria-hidden="true" :title="'Round ' + round.index + ' · ' + formatTime(round.duration)" :style="{ height: Math.max(3, round.duration / (report.slowest || 1) * 100) + '%' }"></span>
        </li>
      </ol>
      <div class="chart-axis" aria-hidden="true"><span>1</span><span>{{ report.rounds.length }}</span></div>
      <dl class="plan-totals">
        <div v-for="[plan, count] in report.plans" :key="plan"><dt>{{ plan }}</dt><dd>{{ count }} {{ count === 1 ? 'round' : 'rounds' }}</dd></div>
      </dl>
    </figure>

    <div class="export-actions">
      <button class="button secondary-button" @click="exportJson">Exportar JSON</button>
      <button class="button secondary-button" @click="exportCsv">Exportar CSV</button>
    </div>
    <button class="button primary" :disabled="!canStart" @click="emit('newWorkout')">Novo treino</button>
  </section>
</template>
