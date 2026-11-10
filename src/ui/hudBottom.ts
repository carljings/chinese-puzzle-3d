/**
 * Shared bottom HUD for every playable product.
 * One flex column: optional meta (fps/tier), optional status/message,
 * instruction hint, then credit/source links — never overlapping.
 */
export interface HudBottomParts {
  /** Inner HTML of the instruction line (`#hint`). */
  hint: string;
  /** Inner HTML of the credit/source line (`#credit`). Omit to hide. */
  credit?: string;
  /** Already-wrapped credit block (e.g. overlay's `creditHtml()`). */
  creditBlock?: string;
  /** Dark stage (iron-wire puzzles) vs paper wood/board games. */
  dark?: boolean;
  /** Optional progress/status line (`#yy-status`). */
  statusHtml?: string;
  /** Optional message block (e.g. 通关 strip). */
  messageBlock?: string;
  /** Show the `#fps` slot in the meta row. */
  fps?: boolean;
  /** Inner HTML of `#tier`. */
  tierHtml?: string;
  /** Already-wrapped tier block. */
  tierBlock?: string;
}

/** Render the shared `.hud-bottom` column. */
export function hudBottomHtml(parts: HudBottomParts): string {
  const credit =
    parts.creditBlock ??
    (parts.credit != null && parts.credit !== ''
      ? `<div class="credit" id="credit">${parts.credit}</div>`
      : '');
  const tier =
    parts.tierBlock ??
    (parts.tierHtml != null && parts.tierHtml !== ''
      ? `<div class="tier" id="tier">${parts.tierHtml}</div>`
      : '');
  const meta =
    parts.fps || tier
      ? `<div class="hud-meta">${parts.fps ? '<div class="fps" id="fps"></div>' : ''}${tier}</div>`
      : '';
  const status = parts.statusHtml != null
    ? `<div id="yy-status" class="yy-status">${parts.statusHtml}</div>`
    : '';
  const dark = parts.dark ? ' hud-bottom-dark' : '';
  return `<div class="hud-bottom${dark}">
      ${parts.messageBlock ?? ''}
      ${meta}
      ${status}
      <div class="hint" id="hint">${parts.hint}</div>
      ${credit}
    </div>`;
}
