// Minimal stroke icons (inline SVG, no icon font — CSP friendly).
const PATHS: Record<string, string> = {
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  doc: "M5 4h10l4 4v12H5zM14 4v5h5",
  list: "M4 5h16M4 12h16M4 19h10",
  info: "M12 8v5M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  play: "M8 5.5v13l10.5-6.5z",
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={1.8} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}
