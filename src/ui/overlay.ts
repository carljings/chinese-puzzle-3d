import type { Game } from '../game';
import { saveTier, savedTier, type QualityPreset, type QualitySource, type QualityTier } from '../quality';
import type { Sound } from '../audio/sound';

const TIER_ZH: Record<QualityTier, string> = { low: '低', mid: '中', high: '高' };

export interface OverlayOptions {
  onBack?: () => void;
}

function creditHtml(game: Game): string {
  const src = game.def.sources?.[0];
  if (!src) return '';
  const page = src.url;
  const licence = 'https://creativecommons.org/licenses/by/4.0/deed.zh-hans';
  const label = (src.title || '榫卯图志').replace(/[<>&"]/g, '');
  return `<div class="credit" id="credit">
      造型依据「${label}」·
      <a href="${page}" target="_blank" rel="noopener noreferrer">榫卯图志 Chinese Joinery</a>
      · <a href="${licence}" target="_blank" rel="noopener noreferrer license">CC BY 4.0</a>
      · 本站已转换/改编
    </div>`;
}

export function mountOverlay(
  root: HTMLElement,
  game: Game,
  q: QualityPreset,
  qSource: QualitySource,
  autoTier: QualityTier,
  sound: Sound,
  opts: OverlayOptions = {},
): void {
  const backBtn = opts.onBack
    ? `<button id="back" type="button" class="back">← 选关</button>`
    : '';
  root.innerHTML = `
    <div class="bar">
      ${backBtn}
      <div class="title">${game.def.name.zh}<span>${game.def.name.en}</span></div>
      <div class="stat">步数 Moves <b id="moves">0</b></div>
      <div class="stat">已拆 Freed <b id="freed">0/${game.def.pieces.length}</b></div>
      <button id="hintbtn" type="button" title="高亮下一步该动的零件">提示 Hint <b id="hintleft">3</b></button>
      <button id="reset" type="button">重置 Reset</button>
      <button id="gear" type="button" aria-label="设置 Settings" title="设置 Settings">⚙</button>
    </div>
    <div class="settings" id="settings" hidden>
      <div class="row"><span>画质 Quality</span>
        <div class="seg" id="qseg">
          <button type="button" data-q="auto">自动</button>
          <button type="button" data-q="low">低</button>
          <button type="button" data-q="mid">中</button>
          <button type="button" data-q="high">高</button>
        </div>
      </div>
      <div class="note" id="qnote"></div>
      <div class="row"><span>声音 Sound</span><button type="button" id="snd"></button></div>
    </div>
    <div class="banner" id="banner" hidden><div class="big">解开了</div><div class="small">Solved! · <span id="bmoves"></span> moves</div></div>
    <div class="hud-bottom">
      <div class="hud-meta">
        <div class="fps" id="fps"></div>
        <div class="tier" id="tier">画质 ${TIER_ZH[q.tier]} ${q.tier.toUpperCase()}${qSource === 'auto' ? ' (auto)' : ''}</div>
      </div>
      <div class="hint" id="hint">按住木条沿轴拖动 · 拖空白处旋转 · 双指缩放<br/>Drag a stick along an axis · drag empty space to orbit</div>
      ${creditHtml(game)}
    </div>
  `;
  const $ = (id: string) => root.querySelector<HTMLElement>('#' + id)!;
  const moves = $('moves');
  const freed = $('freed');
  const banner = $('banner');
  const hint = $('hint');
  const panel = $('settings');
  const hintBtn = root.querySelector<HTMLButtonElement>('#hintbtn')!;
  const hintLeft = $('hintleft');
  $('reset').addEventListener('click', () => game.reset());
  $('gear').addEventListener('click', () => (panel.hidden = !panel.hidden));
  hintBtn.addEventListener('click', () => {
    game.useHint();
  });
  if (opts.onBack) {
    $('back').addEventListener('click', () => opts.onBack?.());
  }

  // quality: the choice is saved and applied with a reload (renderer settings are fixed at start)
  const current = qSource === 'url' ? q.tier : savedTier();
  root.querySelectorAll<HTMLButtonElement>('#qseg button').forEach((b) => {
    if (b.dataset.q === current) b.classList.add('on');
    b.addEventListener('click', () => {
      const t = b.dataset.q as QualityTier | 'auto';
      saveTier(t);
      const u = new URL(location.href);
      u.searchParams.delete('q');
      location.href = u.toString();
    });
  });
  $('qnote').textContent = `自动检测为「${TIER_ZH[autoTier]}」· 当前「${TIER_ZH[q.tier]}」`;
  const snd = $('snd');
  const paintSnd = () => (snd.textContent = sound.enabled ? '开 On' : '关 Off');
  snd.addEventListener('click', () => {
    sound.setEnabled(!sound.enabled);
    paintSnd();
  });
  paintSnd();

  const refresh = () => {
    moves.textContent = String(game.state.moveCount);
    freed.textContent = `${game.state.removed.filter(Boolean).length}/${game.def.pieces.length}`;
    banner.hidden = !game.solved;
    $('bmoves').textContent = String(game.state.moveCount);
    hintLeft.textContent = String(game.hintsLeft);
    hintBtn.disabled = game.hintsLeft <= 0 || game.solved;
    if (game.state.moveCount > 0) hint.classList.add('faded');
    else hint.classList.remove('faded');
  };
  game.onChange(refresh);
  refresh();
}
