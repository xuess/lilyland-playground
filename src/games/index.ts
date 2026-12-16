import type { GameId } from '../data/games';
import type { Game } from '../core/stage';
import type { GameContext } from './types';
import { HopGame } from './hop/HopGame';
import { DrawGame } from './draw/DrawGame';
import { PuzzleGame } from './puzzle/PuzzleGame';
import { RhythmGame } from './rhythm/RhythmGame';
import { HuntGame } from './hunt/HuntGame';
import { BuildGame } from './build/BuildGame';

export interface MiniGame extends Game {
  start: () => void;
}

export function createMiniGame(id: GameId, ctx: GameContext): MiniGame | null {
  switch (id) {
    case 'hop':
      return new HopGame(ctx);
    case 'draw':
      return new DrawGame(ctx);
    case 'puzzle':
      return new PuzzleGame(ctx);
    case 'rhythm':
      return new RhythmGame(ctx);
    case 'hunt':
      return new HuntGame(ctx);
    case 'build':
      return new BuildGame(ctx);
    default:
      return null;
  }
}
