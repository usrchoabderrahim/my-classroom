/* Flat drawn people. The mouth opens and closes only while that person's voice plays or their
   words are arriving; under reduced motion it stays still. */

export type Hair = 'bob' | 'crop' | 'curls' | 'bun' | 'teacher' | 'you';

const SKIN: Record<Hair, string> = {
  teacher: '#8d5a3b', bob: '#f1c7a3', curls: '#c68a5e', crop: '#e0ac86', bun: '#6e4630', you: '#d9a47e',
};
const HAIR: Record<Hair, string> = {
  teacher: '#2b2b2b', bob: '#3a2a1e', curls: '#1f1a17', crop: '#7a4b2a', bun: '#141414', you: '#2e2219',
};

function hairShape(h: Hair) {
  switch (h) {
    case 'bob': return <path d="M30 56c0-22 12-34 30-34s30 12 30 34v18H80V52c-6-6-14-9-20-9s-14 3-20 9v22H30z" />;
    case 'crop': return <path d="M33 50c2-18 13-27 27-27s25 9 27 27c-8-7-17-10-27-10s-19 3-27 10z" />;
    case 'curls': return (
      <g>
        {[[36, 44], [46, 32], [60, 28], [74, 32], [84, 44], [40, 56], [80, 56]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="10" />)}
      </g>
    );
    case 'bun': return (
      <g>
        <circle cx="60" cy="18" r="10" />
        <path d="M32 52c0-18 12-28 28-28s28 10 28 28c-7-8-17-12-28-12s-21 4-28 12z" />
      </g>
    );
    case 'teacher': return <path d="M33 48c1-15 12-24 27-24s26 9 27 24c-4-3-8-5-12-5-5-6-11-8-15-8s-10 2-15 8c-4 0-8 2-12 5z" />;
    case 'you': return <path d="M32 50c0-17 12-27 28-27s28 10 28 27c-3-2-7-4-11-4l-3-8-4 8H46l-4-8-3 8c-3 0-5 2-7 4z" />;
  }
}

export function Avatar({ hair, shirt, talking, size = 96 }: { hair: Hair; shirt: string; talking?: boolean; size?: number }) {
  return (
    <svg className={'avatar' + (talking ? ' talking' : '')} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <path d="M14 120c2-22 18-34 46-34s44 12 46 34z" fill={shirt} />
      {hair === 'teacher' && <path d="M48 88l12 16 12-16" fill="none" stroke="#eef0e8" strokeWidth="4" strokeLinejoin="round" />}
      <rect x="52" y="74" width="16" height="16" rx="4" fill={SKIN[hair]} />
      <circle cx="60" cy="56" r="27" fill={SKIN[hair]} />
      <g fill={HAIR[hair]}>{hairShape(hair)}</g>
      <circle cx="50" cy="57" r="3.2" fill="#1b1b1b" />
      <circle cx="70" cy="57" r="3.2" fill="#1b1b1b" />
      {hair === 'teacher' && (
        <g fill="none" stroke="#1b1b1b" strokeWidth="2.2">
          <circle cx="50" cy="57" r="8" /><circle cx="70" cy="57" r="8" /><path d="M58 57h4" />
        </g>
      )}
      <ellipse className="mouth" cx="60" cy="71" rx="6" ry="2.6" fill="#5a2620" />
    </svg>
  );
}
