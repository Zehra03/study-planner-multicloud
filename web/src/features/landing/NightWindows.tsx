// The landing art: a night landscape seen through seven arched panes whose
// tops trace the same ridge as the logo. Flat shapes only, no photographs.

const PANE_W = 88;
const GAP = 12;
const TOPS = [300, 220, 130, 40, 130, 220, 300];
const BOTTOM = 860;
const WIDTH = TOPS.length * PANE_W + (TOPS.length - 1) * GAP;

// Fixed star positions, so the picture is the same on every visit.
const STARS: [number, number, number][] = [
  [40, 360, 1.4], [70, 420, 1], [130, 300, 1.2], [160, 390, 0.9], [215, 250, 1.3], [240, 330, 1],
  [290, 170, 1.1], [315, 260, 1.5], [350, 90, 1.2], [372, 200, 0.9], [398, 140, 1.3], [430, 230, 1],
  [462, 175, 1.4], [505, 280, 1], [530, 240, 1.2], [575, 330, 1.1], [610, 300, 0.9], [650, 380, 1.3],
  [668, 340, 1], [110, 470, 0.8], [560, 420, 0.8], [330, 330, 0.8],
];

export function NightWindows() {
  return (
    <svg className="night-windows" viewBox={`0 0 ${WIDTH} ${BOTTOM}`} role="img" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="sevenly-panes">
          {TOPS.map((top, i) => (
            <rect key={i} x={i * (PANE_W + GAP)} y={top} width={PANE_W} height={BOTTOM - top} rx={PANE_W / 2} />
          ))}
        </clipPath>
      </defs>

      <g clipPath="url(#sevenly-panes)">
        <rect width={WIDTH} height={BOTTOM} fill="#1F1D36" />
        {STARS.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill="#E4DFF0" opacity={0.75} />
        ))}
        <circle cx={468} cy={214} r={30} fill="#E4DFF0" />
        <circle cx={481} cy={206} r={27} fill="#1F1D36" />
        {/* far, middle and near ridges, with a band of mist between them */}
        <path d="M0 560 L80 505 L150 528 L235 452 L300 482 L372 392 L440 448 L520 410 L600 468 L688 440 V860 H0Z" fill="#3A3760" />
        <rect y={560} width={WIDTH} height={46} fill="#C9C2DE" opacity={0.1} />
        <path d="M0 640 L110 586 L210 616 L330 534 L440 604 L540 566 L688 624 V860 H0Z" fill="#2C2A4A" />
        <rect y={662} width={WIDTH} height={30} fill="#C9C2DE" opacity={0.07} />
        <path d="M0 748 L130 700 L280 736 L400 690 L540 728 L688 694 V860 H0Z" fill="#16142A" />
        {/* a lit window far below: someone planning their week */}
        <rect x={421} y={742} width={7} height={9} rx={1} fill="#E9C99A" />
      </g>

      {TOPS.map((top, i) => (
        <rect
          key={i}
          x={i * (PANE_W + GAP) + 0.75}
          y={top + 0.75}
          width={PANE_W - 1.5}
          height={BOTTOM - top - 1.5}
          rx={PANE_W / 2 - 0.75}
          fill="none"
          stroke="#C9C2DE"
          strokeOpacity={0.35}
          strokeWidth={1.5}
        />
      ))}
    </svg>
  );
}
