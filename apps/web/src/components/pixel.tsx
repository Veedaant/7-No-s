import { useMemo } from 'react';
import type { Interest } from '@7nos/shared';

/** Tiny pixel-art engine: sprites are string grids, one char per pixel. */
const PALETTE: Record<string, string> = {
  k: '#0a1030', // outline navy
  w: '#ffffff',
  r: '#ef2b2b',
  y: '#ffd23f',
  o: '#ff8a1f',
  g: '#3ddc84',
  b: '#2f7bff',
  s: '#8fd3ff',
  p: '#ff6fb5',
  n: '#9a6330',
  l: '#c8f31d',
  d: '#3b4261',
  m: '#aab2d5',
  c: '#d8efff',
};

type Sprite = readonly string[];

const SPRITES = {
  Bollywood: [
    '..kkkkkkkk..',
    '.kyykyykyyk.',
    '.kkkkkkkkkk.',
    '............',
    '.kkkkkkkkkk.',
    '.kddddddddk.',
    '.kdwwddwwdk.',
    '.kddddddddk.',
    '.kdwwwwwwdk.',
    '.kddddddddk.',
    '.kkkkkkkkkk.',
    '............',
  ],
  Hollywood: [
    '.....kk.....',
    '.....yy.....',
    '....kyyk....',
    'kkkkyyyykkkk',
    'kyyyyyyyyyyk',
    '.kyyyyyyyyk.',
    '..kyyyyyyk..',
    '..kyyyyyyk..',
    '.kyyyk.kyyk.',
    '.kyyk..kyyk.',
    '.kk......kk.',
    '............',
  ],
  Politicians: [
    '............',
    '....wwww....',
    '....wkkw....',
    '....wwww....',
    '.kkkkkkkkkk.',
    '.kbbbbbbbbk.',
    '.kbbwwwwbbk.',
    '.kbbbbbbbbk.',
    '.kbbbbbbbbk.',
    '.kbbbbbbbbk.',
    '.kkkkkkkkkk.',
    '............',
  ],
  Cricket: [
    '..........kk',
    '.........knk',
    '........knnk',
    '.......knnk.',
    '......knnk..',
    '.....knnk...',
    '....knnk....',
    '...kyyk.....',
    '..kyyk..kkk.',
    '..kkk..krrrk',
    '.......krrk.',
    '........kk..',
  ],
  Football: [
    '....kkkk....',
    '..kkwwwwkk..',
    '.kwwwkkwwwk.',
    '.kwwkkkkwwk.',
    'kwwwwkkwwwwk',
    'kwkkwwwwkkwk',
    'kwwkkwwkkwwk',
    'kwwwwkkwwwwk',
    '.kwwkkkkwwk.',
    '.kwwwkkwwwk.',
    '..kkwwwwkk..',
    '....kkkk....',
  ],
  'Other sports': [
    '.kkkkkkkkkk.',
    'kkyyywyyyykk',
    'k.kyywyyyk.k',
    'k.kyyyyyyk.k',
    'kkkyyyyyykkk',
    '.kkkyyyykkk.',
    '...kkyykk...',
    '.....yy.....',
    '.....yy.....',
    '...kkkkkk...',
    '..kyyyyyyk..',
    '..kkkkkkkk..',
  ],
  Music: [
    '...kkkkkkkk.',
    '...kbbbbbbk.',
    '...kbkkkkbk.',
    '...kb....bk.',
    '...kb....bk.',
    '...kb....bk.',
    '.kkkb..kkkb.',
    'kbbbbkkbbbbk',
    'kbbbbkkbbbbk',
    '.kkkk..kkkk.',
    '............',
    '............',
  ],
  'Business and tech': [
    '....kkkk....',
    '...kyyyyk...',
    '..kyywwyyk..',
    '..kyywyyyk..',
    '..kyyyyyyk..',
    '..kyyyyyyk..',
    '...kyyyyk...',
    '....kyyk....',
    '....kddk....',
    '....kmmk....',
    '....kddk....',
    '.....kk.....',
  ],
  History: [
    '.kkkkkkkkkk.',
    '.kwwwwwwwwk.',
    '.kkkkkkkkkk.',
    '..kwmwwmwk..',
    '..kwmwwmwk..',
    '..kwmwwmwk..',
    '..kwmwwmwk..',
    '..kwmwwmwk..',
    '.kkkkkkkkkk.',
    '.kwwwwwwwwk.',
    '.kkkkkkkkkk.',
    '............',
  ],
  Scientists: [
    '....kkkk....',
    '....kssk....',
    '....kssk....',
    '....kssk....',
    '...kssssk...',
    '..kssggssk..',
    '.kssgggggsk.',
    '.kgggwgggggk',
    '.kggggggwggk',
    '.kgggggggggk',
    '..kkkkkkkkk.',
    '............',
  ],
  'Social media and YouTubers': [
    '.kkkkkkkkkk.',
    'kkrrrrrrrrkk',
    'krrrwrrrrrrk',
    'krrrwwrrrrrk',
    'krrrwwwrrrrk',
    'krrrwwwwrrrk',
    'krrrwwwrrrrk',
    'krrrwwrrrrrk',
    'krrrwrrrrrrk',
    'kkrrrrrrrrkk',
    '.kkkkkkkkkk.',
    '............',
  ],
  'Authors and literature': [
    '..kkkkkkkk..',
    '.kbbbbbbbbk.',
    '.kbwwwwwwbk.',
    '.kbwkkkkwbk.',
    '.kbwwwwwwbk.',
    '.kbbbbbbbbk.',
    '.kbbbbbbbbk.',
    '.kbbbbbbbbk.',
    '.kwwwwwwwwk.',
    '.kwwwwwwwwk.',
    '.kkkkkkkkkk.',
    '............',
  ],
  'Anime and cartoons': [
    '...kkkkkk...',
    '..kyyyyyyk..',
    '.kyyyyyyyyk.',
    'kyykkyykkyyk',
    'kyykkyykkyyk',
    'kyyyyyyyyyyk',
    'kyykyyyykyyk',
    'kyyykkkkyyyk',
    '.kyyyyyyyyk.',
    '..kyyyyyyk..',
    '...kkkkkk...',
    '............',
  ],
  Gaming: [
    '............',
    '............',
    '.kkkkkkkkkk.',
    'kddddddddddk',
    'kddwddddrddk',
    'kdwwwddrdgdk',
    'kddwddddgddk',
    'kddddddddddk',
    '.kddkkkkddk.',
    '.kkk.....kkk',
    '............',
    '............',
  ],
  'Art and fashion': [
    '............',
    '...kkkkkk...',
    '..kwwwwwwk..',
    '.kwrwwywbwk.',
    'kwwwwwwwwwwk',
    'kwgwwwwkkwwk',
    'kwwwwwwkkwwk',
    'kwwwwwwwwwk.',
    '.kwwwwwwwk..',
    '..kkkkkkk...',
    '............',
    '............',
  ],
  Other: [
    '............',
    '.....kk.....',
    '....kyyk....',
    '....kyyk....',
    'kkkkyyyykkkk',
    'kyyyywwyyyyk',
    'kyyyywwyyyyk',
    'kkkkyyyykkkk',
    '....kyyk....',
    '....kyyk....',
    '.....kk.....',
    '............',
  ],
} satisfies Record<Interest, Sprite>;

const EXTRA = {
  pin: [
    '...kkkkkk...',
    '..krrrrrrk..',
    '.krwwrrrrrk.',
    '.krwrrrrrrk.',
    'krrrbbbbrrrk',
    'krrrbssbrrrk',
    'krrrbssbrrrk',
    'krrrbbbbrrrk',
    'krrrrrrrrrrk',
    '.krrrrrrrrk.',
    '.krrrrrrrrk.',
    '..krrrrrrk..',
    '...krrrrk...',
    '....krrk....',
    '.....kk.....',
  ],
  cloud: [
    '........cccc..........',
    '......ccwwwwcccc......',
    '...cccwwwwwwwwwwcc....',
    '.ccwwwwwwwwwwwwwwcc...',
    'ccwwwwwwwwwwwwwwwwwcc.',
    'cwwwwwwwwwwwwwwwwwwwwc',
    '.ccwwwwwwwwwwwwwwwcc..',
    '...cccccccccccccccc...',
  ],
} satisfies Record<string, Sprite>;

export type SpriteName = Interest | keyof typeof EXTRA;

const ALL: Record<string, Sprite> = { ...SPRITES, ...EXTRA };

export function PixelArt({ name, className = '', title }: { name: SpriteName; className?: string; title?: string }) {
  const sprite = ALL[name];
  const rects = useMemo(() => {
    const out: { x: number; y: number; w: number; c: string }[] = [];
    sprite.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x];
        if (ch === '.' || !PALETTE[ch]) {
          x++;
          continue;
        }
        let w = 1;
        while (row[x + w] === ch) w++;
        out.push({ x, y, w, c: PALETTE[ch] });
        x += w;
      }
    });
    return out;
  }, [sprite]);
  const width = sprite[0].length;
  return (
    <svg
      viewBox={`0 0 ${width} ${sprite.length}`}
      className={className}
      shapeRendering="crispEdges"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.c} />
      ))}
    </svg>
  );
}

/** Per-interest tile colours (gradient) for the picker tiles and backdrops. */
export const INTEREST_THEME: Record<Interest, { from: string; to: string }> = {
  Bollywood: { from: '#ff5fa2', to: '#ff9a3c' },
  Hollywood: { from: '#7a3cff', to: '#ff4fa0' },
  Politicians: { from: '#2457ff', to: '#14b8ff' },
  Cricket: { from: '#17a34a', to: '#7ddc3c' },
  Football: { from: '#0f9d58', to: '#1ec9a0' },
  'Other sports': { from: '#f59e0b', to: '#ef4444' },
  Music: { from: '#6d28d9', to: '#2f7bff' },
  'Business and tech': { from: '#0ea5e9', to: '#6366f1' },
  History: { from: '#a16207', to: '#d97706' },
  Scientists: { from: '#0d9488', to: '#22c55e' },
  'Social media and YouTubers': { from: '#dc2626', to: '#f97316' },
  'Authors and literature': { from: '#1d4ed8', to: '#7c3aed' },
  'Anime and cartoons': { from: '#ec4899', to: '#f59e0b' },
  Gaming: { from: '#4f46e5', to: '#06b6d4' },
  'Art and fashion': { from: '#db2777', to: '#a855f7' },
  Other: { from: '#475569', to: '#2563eb' },
};

/** Selectable tile with the interest's pixel art behind the label. */
export function InterestTile({
  interest,
  selected,
  onClick,
  role,
  badge,
  highlight = false,
}: {
  interest: Interest;
  selected: boolean;
  onClick: () => void;
  role: 'checkbox' | 'radio';
  badge?: string;
  highlight?: boolean;
}) {
  const t = INTEREST_THEME[interest];
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      aria-label={interest}
      onClick={onClick}
      style={{ backgroundImage: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
      className={`group relative min-h-[5.5rem] overflow-hidden rounded-xl border-[3px] p-2 text-left transition active:translate-y-0.5 ${
        selected
          ? 'border-neon shadow-[0_0_0_3px_#1d4ed8,0_4px_0_3px_#0a1030]'
          : `border-navy-900 shadow-[0_4px_0_#0a1030] ${highlight ? 'ring-2 ring-amber-300' : ''}`
      }`}
    >
      <PixelArt
        name={interest}
        className={`pointer-events-none absolute -bottom-2 -right-2 size-[4.5rem] transition ${selected ? 'opacity-100' : 'opacity-70 group-hover:opacity-90'}`}
      />
      <span className="relative z-10 block max-w-[70%] font-pixel text-[0.85rem] font-extrabold uppercase leading-tight text-white [text-shadow:2px_2px_0_#0a1030]">
        {interest}
      </span>
      {badge && (
        <span className="relative z-10 mt-1 inline-block rounded bg-navy-900/80 px-1.5 py-0.5 font-pixel text-[0.65rem] font-bold text-neon">{badge}</span>
      )}
      {selected && (
        <span className="absolute right-1.5 top-1.5 z-10 grid size-6 place-items-center rounded bg-neon font-pixel text-sm font-bold text-navy-900 shadow-[0_2px_0_#0a1030]" aria-hidden="true">
          ✓
        </span>
      )}
    </button>
  );
}

/** Small inline sprite used instead of emoji in chips. */
export function InterestIcon({ interest, className = 'size-5' }: { interest: Interest; className?: string }) {
  return <PixelArt name={interest} className={className} />;
}

/** Big, faded sprite sitting behind a section. */
export function ArtBackdrop({ interest, className = '' }: { interest: Interest; className?: string }) {
  const t = INTEREST_THEME[interest];
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`} aria-hidden="true">
      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: `linear-gradient(135deg, ${t.from}, ${t.to})` }} />
      <PixelArt name={interest} className="absolute -bottom-6 -right-4 size-44 opacity-40" />
    </div>
  );
}
