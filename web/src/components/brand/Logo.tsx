// The Sevenly mark: seven slender panes whose heights trace a ridge. Seven
// habits, seven days of the week; seven windows onto one view.

const PANES = [
  { y: 11, h: 7 },
  { y: 8, h: 10 },
  { y: 4.5, h: 13.5 },
  { y: 1, h: 17 },
  { y: 4.5, h: 13.5 },
  { y: 8, h: 10 },
  { y: 11, h: 7 },
];

export function LogoMark({ size = 28, tone = 'ink' }: { size?: number; tone?: 'ink' | 'ivory' }) {
  const fill = tone === 'ink' ? 'var(--ink)' : 'var(--ivory)';
  const accent = tone === 'ink' ? 'var(--sage)' : 'var(--dawn)';
  return (
    <svg width={size} height={size} viewBox="0 0 26 19" aria-hidden="true" focusable="false">
      {PANES.map((pane, i) => (
        <rect key={i} x={i * 3.75} y={pane.y} width={2.5} height={pane.h} rx={1.25} fill={i === 3 ? accent : fill} />
      ))}
    </svg>
  );
}

export function Logo({ size = 26, tone = 'ink' }: { size?: number; tone?: 'ink' | 'ivory' }) {
  return (
    <span className={`logo logo--${tone}`}>
      <LogoMark size={size} tone={tone} />
      <span className="logo__word">Sevenly</span>
    </span>
  );
}
