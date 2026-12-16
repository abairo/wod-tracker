export const stageLabels: Record<string, string> = {
  initial_run: 'Corrida inicial',
  bodyweight_rounds: 'Rounds',
  final_run: 'Corrida final',
};

export const exerciseLabels: Record<string, string> = {
  pull_up: 'Barras',
  push_up: 'Flexões',
  air_squat: 'Agachamentos',
};

export function formatTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const right = String(seconds % 60).padStart(2, '0');
  return hours > 0
    ? hours + ':' + String(minutes % 60).padStart(2, '0') + ':' + right
    : String(minutes).padStart(2, '0') + ':' + right;
}
