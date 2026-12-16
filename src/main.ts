import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { Workout } from './application/use-cases/workout.ts';
import murph from './data/workouts/murph.json';
import { isDefinition } from './domain/validation.ts';
import { LocalSessionRepository, withWorkoutLock } from './infrastructure/storage.ts';
import App from './presentation/App.vue';
import { createWorkoutStore } from './presentation/store.ts';
import './presentation/styles.css';

if (!isDefinition(murph)) throw new Error('Invalid Murph definition');

const repository = new LocalSessionRepository(() => localStorage);
const workout = new Workout({ now: () => Date.now() }, repository);
const useWorkout = createWorkoutStore({ workout, definition: murph, withLock: withWorkoutLock });
const pinia = createPinia();
const store = useWorkout(pinia);
createApp(App, { store, definition: murph, repository }).use(pinia).mount('#app');
