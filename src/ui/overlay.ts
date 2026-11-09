import type { Game } from '../game';
import type { QualityPreset } from '../quality';

export function mountOverlay(root: HTMLElement, game: Game, q: QualityPreset, qSource: string): void {
  root.innerHTML = `
    <div class="bar">
      <div class="title">${game.def.name.zh}<span>${game.def.name.en}</span></div>
      <div class="stat">步数 Moves <b id="moves">0</b></div>
      <div class="stat">已拆 Freed <b id="freed">0/${game.def.pieces.length}</b></div>
      <button id="reset" type="button">重置 Reset</button>
    </div>
    <div class="hint" id="hint">按住木条沿轴拖动 · 拖空白处旋转 · 双指缩放<br/>Drag a stick along an axis · drag empty space to orbit</div>
    <div class="banner" id="banner" hidden><div class="big">解开了</div><div class="small">Solved! · <span id="bmoves"></span> moves</div></div>
    <a class="tier" id="tier" href="?q=${q.tier === 'low' ? 'high' : 'low'}" title="切换画质 / switch quality">画质 ${q.tier.toUpperCase()}${qSource === 'auto' ? ' (auto)' : ''}</a>
    <div class="fps" id="fps"></div>
  `;
  const $ = (id: string) => root.querySelector<HTMLElement>('#' + id)!;
  const moves = $('moves');
  const freed = $('freed');
  const banner = $('banner');
  const hint = $('hint');
  $('reset').addEventListener('click', () => game.reset());
  const refresh = () => {
    moves.textContent = String(game.state.moveCount);
    freed.textContent = `${game.state.removed.filter(Boolean).length}/${game.def.pieces.length}`;
    banner.hidden = !game.solved;
    $('bmoves').textContent = String(game.state.moveCount);
    if (game.state.moveCount > 0) hint.classList.add('faded');
    else hint.classList.remove('faded');
  };
  game.onChange(refresh);
  refresh();
}
