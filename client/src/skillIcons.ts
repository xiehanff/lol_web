import {rosterSkillShapes} from './rosterSkillIcons';
import {expandedSkillShapes} from './expandedSkillIcons';
import {newSkillShapes} from './newSkillIcons';
import type { ChampionId, SkillKey } from './protocol';

// Original compact geometric glyphs, one for each ability (no external assets).
const shapes: Record<string, Record<SkillKey | 'P', string>> = {
  ...newSkillShapes,
  ...expandedSkillShapes,
  ...rosterSkillShapes,
  vayne: {
    P: 'M3 13 12 4 21 13 15 12 12 19 9 12Z',
    Q: 'M4 14 9 6 17 5 21 11 17 18 8 19 5 16 12 16 15 12 12 9 8 12Z',
    W: 'M4 5H7V19H4ZM10 3H13V21H10ZM16 5H19V19H16Z',
    E: 'M2 11H15V6L22 12 15 18V13H2Z',
    R: 'M3 4 12 8 21 4 18 17 12 21 6 17ZM8 11 12 15 16 11Z',
  },
  malphite: {
    P: 'M12 2 21 7 19 17 12 22 5 17 3 7ZM12 7 8 10 9 15 12 17 15 15 16 10Z',
    Q: 'M6 4 15 3 21 9 20 17 12 21 4 16 3 9ZM7 8 16 7 17 10 10 16 7 13Z',
    W: 'M2 12 7 8 9 13 12 4 15 13 17 8 22 12 19 20H5Z',
    E: 'M12 2 14 8 21 5 18 11 23 15 15 15 12 22 9 15 1 15 6 11 3 5 10 8Z',
    R: 'M2 21 8 10 5 9 15 2 22 4 20 15 17 12 6 22Z',
  },
  vi: {
    P: 'M12 2 21 6V15L12 22 3 15V6ZM12 6 7 9V13L12 17 17 13V9Z',
    Q: 'M2 8H9V4L13 7 19 7 22 12 19 17H10L7 20 4 16 8 12H2Z',
    W: 'M3 3H7V15L5 21 3 15ZM10 3H14V15L12 21 10 15ZM17 3H21V15L19 21 17 15Z',
    E: 'M2 10H8L12 5 15 7 13 10 22 4 19 12 22 20 13 14 15 17 12 19 8 14H2Z',
    R: 'M12 1 19 8 14 8V15H19L12 23 5 15H10V8H5Z',
  },
};
export function skillIcon(champion: ChampionId, key: SkillKey | 'P'): string {
  return `<svg class="skill-art skill-art-${champion}" viewBox="0 0 24 24" aria-hidden="true"><path d="${shapes[champion][key]}" fill="currentColor" fill-rule="evenodd"/></svg>`;
}
