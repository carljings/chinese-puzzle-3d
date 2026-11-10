import './style.css';
import { navigate, onRouteChange, parseHash } from './router';
import type { BootHandles } from './bootTypes';

const stage = document.getElementById('stage')!;
const ui = document.getElementById('ui')!;
const pickerRoot = document.getElementById('picker-root')!;

let boot: BootHandles | null = null;
let currentGameId: string | null = null;
let starting = false;

async function showPicker(): Promise<void> {
  if (boot) {
    boot.dispose();
    boot = null;
  }
  currentGameId = null;
  stage.hidden = true;
  ui.hidden = true;
  pickerRoot.hidden = false;
  document.title = '3D 传统益智 · 选关';
  document.body.classList.add('picker-mode');
  document.body.classList.remove('game-mode');
  const { mountPicker } = await import('./ui/picker');
  mountPicker(pickerRoot, {
    onSelect: (entry) => {
      navigate(entry.id);
    },
  });
}

async function showGame(id: string): Promise<void> {
  if (starting) return;
  if (currentGameId === id && boot) return;
  starting = true;
  try {
    if (boot) {
      boot.dispose();
      boot = null;
      currentGameId = null;
    }
    const { unmountPicker } = await import('./ui/picker');
    unmountPicker(pickerRoot);
    pickerRoot.hidden = true;
    stage.hidden = false;
    ui.hidden = false;
    document.body.classList.remove('picker-mode');
    document.body.classList.add('game-mode');
    const { bootGame } = await import('./bootGame');
    boot = await bootGame(id, stage, ui, {
      onBack: () => navigate(null),
    });
    currentGameId = id;
  } finally {
    starting = false;
  }
}

async function syncRoute(): Promise<void> {
  const route = parseHash(location.hash || '');
  if (route.kind === 'game') await showGame(route.id);
  else await showPicker();
}

onRouteChange(() => {
  void syncRoute();
});
void syncRoute();
