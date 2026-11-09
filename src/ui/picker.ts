import { CATALOG, type CatalogEntry } from '../data/catalog';

export interface PickerHandlers {
  onSelect: (entry: CatalogEntry) => void;
}

function cardHtml(e: CatalogEntry): string {
  const disabled = e.status !== 'playable';
  const badge = disabled
    ? '<span class="badge coming">制作中</span>'
    : '<span class="badge play">可玩</span>';
  return `
    <button type="button" class="card${disabled ? ' disabled' : ''}" data-id="${e.id}"${
      disabled ? ' disabled aria-disabled="true"' : ''
    }>
      <div class="thumb" style="background:linear-gradient(135deg,${e.accent},${e.accent}99 55%,#c4a882)">
        <span class="glyph">${e.glyph}</span>
      </div>
      <div class="meta">
        <div class="name">${e.name.zh}<span class="en">${e.name.en}</span></div>
        <div class="blurb">${e.blurb}</div>
        ${badge}
      </div>
    </button>`;
}

/** Mount the temporary level picker (no WebGL). */
export function mountPicker(root: HTMLElement, handlers: PickerHandlers): void {
  root.innerHTML = `
    <div class="picker" id="picker">
      <header class="picker-head">
        <h1>3D 传统益智</h1>
        <p class="sub">临时选关 · 共 ${CATALOG.length} 款 · 木质主题</p>
      </header>
      <div class="grid" role="list">
        ${CATALOG.map(cardHtml).join('')}
      </div>
      <footer class="picker-foot">正式首页「珍宝阁」稍后上线 · 制作中的玩具点不进去</footer>
    </div>`;
  root.querySelectorAll<HTMLButtonElement>('button.card:not(.disabled)').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id!;
      const entry = CATALOG.find((c) => c.id === id);
      if (entry && entry.status === 'playable') handlers.onSelect(entry);
    });
  });
}

export function unmountPicker(root: HTMLElement): void {
  root.innerHTML = '';
}
