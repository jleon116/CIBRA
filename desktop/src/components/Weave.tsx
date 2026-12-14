// Anillo tejido (pintas del sombrero vueltiao): indica el estado de protección.
export type Status = 'protected' | 'attention' | 'at_risk' | 'unknown';

const zigzag = (radius: number, teeth: number, depth: number) =>
  Array.from({ length: teeth * 2 }, (_, i) => {
    const angle = (Math.PI * i) / teeth;
    const r = radius + (i % 2 ? depth : -depth);
    return `${(100 + r * Math.cos(angle)).toFixed(1)},${(100 + r * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');

export function Weave({ status, busy = false, size = 184 }: { status: Status; busy?: boolean; size?: number }) {
  return (
    <svg className={`weave ${status}${busy ? ' busy' : ''}`} width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      <g className="turn">
        <circle cx="100" cy="100" r="94" className="thread" strokeWidth="6" strokeDasharray="9.84 9.84" />
        <polygon points={zigzag(80, 30, 6)} className="thread" strokeWidth="4" />
      </g>
      <g className="turn back">
        <circle cx="100" cy="100" r="64" className="thread" strokeWidth="9" strokeDasharray="4 4.38" />
      </g>
      <circle cx="100" cy="100" r="50" className="core" />
      <path className="mark" d={
        status === 'protected' ? 'M78 101l16 16 30-33'
          : status === 'unknown' ? 'M88 88c0-16 25-16 25 0 0 10-13 10-13 22M100 122v1'
            : 'M100 76v30M100 121v1'
      } />
    </svg>
  );
}
