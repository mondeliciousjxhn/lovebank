// A few small glass shapes drifting behind a dashboard (decoration only: hidden from screen
// readers, ignored by the mouse, still when the device asks for reduced motion, not on phones).
const SHAPES = [
  { cls: 'right-[-1.75rem] top-[46rem] h-10 w-10 rounded-lg', r: '28deg', bg: 'linear-gradient(135deg, rgb(255 255 255 / 0.9), rgb(214 199 245 / 0.55) 50%, rgb(238 220 174 / 0.6))', delay: '0s' },
  { cls: 'left-[38%] top-[-0.75rem] h-4 w-4 rounded-full', bg: 'radial-gradient(circle at 32% 30%, #fff, rgb(187 164 238 / 0.8) 55%, rgb(217 185 120 / 0.6))', delay: '-3s' },
  { cls: 'right-[22%] top-[26rem] h-3.5 w-3.5 rounded-[3px]', r: '45deg', bg: 'linear-gradient(135deg, #fff, rgb(217 185 120 / 0.75))', delay: '-5s' },
  { cls: 'left-[-1.25rem] top-[34rem] h-12 w-12 rounded-full border-[3px] border-white/80 dark:border-white/20', delay: '-2s' },
  { cls: 'right-[-0.75rem] top-[52rem] h-6 w-6 rounded-full', bg: 'radial-gradient(circle at 32% 30%, #fff, rgb(235 227 251 / 0.85) 50%, rgb(156 125 230 / 0.6))', delay: '-6s' },
];

export default function Crystals() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 hidden lg:block" aria-hidden="true">
      {SHAPES.map((s, i) => (
        <span key={i} className={`av-crystal ${s.cls} shadow-[0_10px_24px_-8px_rgb(57_28_112/0.35)]`}
          style={{ background: s.bg, '--r': s.r || '0deg', animationDelay: s.delay }} />
      ))}
    </div>
  );
}
