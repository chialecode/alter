const peaks = [
  [102, 84, 92, 68, 77, 64, 80, 93, 105, 90, 81, 68, 78, 56, 75, 84, 96],
  [94, 66, 79, 88, 102, 87, 95, 111, 118, 107, 94, 83, 91, 77, 66, 87, 81],
  [106, 95, 75, 91, 78, 102, 110, 120, 128, 112, 105, 99, 87, 93, 104, 97, 103],
  [104, 98, 93, 104, 116, 112, 123, 136, 137, 129, 116, 114, 97, 91, 79, 103, 114],
];

// A deterministic silhouette keeps the fine ridgeline still while typing.
function ridge(points: number[], layer: number) {
  const path = ['M0 164'];
  for (let x = 0; x < 640; x++) {
    const i = Math.floor(x / 40);
    const t = x / 40 - i;
    const level = (points[i] ?? 0) * (1 - t) + (points[i + 1] ?? 0) * t;
    const detail =
      Math.sin(x * 0.17 + layer) * 2 + Math.cos(x * 0.59 + layer) + Math.sin(x * 4.8 + layer) * 1.5;
    path.push(`L${x} ${(level + detail).toFixed(1)}`);
  }
  return `${path.join(' ')} L640 164 Z`;
}
const mountains = peaks.map(ridge);

export function Landscape() {
  return (
    <svg className="landscape" aria-hidden="true" viewBox="0 0 640 164">
      <defs>
        <linearGradient id="mist" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".72" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="var(--glow)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <circle
        cx="320"
        cy="77"
        r="58"
        fill="none"
        stroke="var(--accent)"
        strokeOpacity=".18"
        strokeWidth=".8"
      />
      <circle cx="320" cy="77" r="41" fill="url(#sun)" />
      {mountains.map((path, i) => (
        <g key={path}>
          <path d={path} fill="var(--paper)" />
          <path d={path} fill="url(#mist)" opacity={0.45 + 0.16 * i} />
        </g>
      ))}
      <path
        d="M386 51q5 -1 8 3q1 -4 7 -6M406 42q3 -1 6 2q1 -3 5 -4M407 59q3 0 5 2q1 -3 5 -3"
        stroke="currentColor"
        strokeWidth="1.3"
        fill="none"
      />
    </svg>
  );
}
