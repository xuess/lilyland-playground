import type { Stage } from '../core/stage';
import type { UI } from '../ui/ui';
import type { Save } from '../core/save';
import type { GameMeta } from '../data/games';

export interface GameResult {
  stars: number;
  message: string;
  statText: string;
}

export interface GameContext {
  stage: Stage;
  ui: UI;
  save: Save;
  meta: GameMeta;
  onFinish: (result: GameResult) => void;
}

export interface HudButton {
  el: HTMLButtonElement;
  setLabel: (html: string) => void;
}
