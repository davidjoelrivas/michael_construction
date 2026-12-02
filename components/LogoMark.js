// ---------------------------------------------------------------------------
// Marca "Maykar Professional Painting" — reinterpretada en SVG a partir de
// la dirección final aprobada en la guía de marca (icono M/techo de casa
// en azul marino + "ala"/pincelada naranja como acento fijo, wordmark en
// dos líneas "MAYKAR" / "PROFESSIONAL PAINTING"). Vive como componente
// inline en vez de un archivo de imagen exportado para poder recolorearla
// según el fondo (variant "dark" = marca azul marino para header/footer
// claros, "light" = marca blanca para el hero con foto y fondos oscuros)
// sin mantener múltiples PNG ni arrastrar nunca un rectángulo blanco
// detrás del logo. El naranja de marca (#F47B20) no cambia entre
// variantes: es el color de acento fijo de la identidad aprobada.
// ---------------------------------------------------------------------------

// Monograma "MK" (Maykar) con una pincelada naranja debajo, tomado de la idea
// del logo del cliente (las letras MK + la pintura), simplificado para que se
// lea bien a tamaño pequeño en el header, el footer y el favicon. El logo
// completo del cliente (casa, pintor, pincelada) vive en /brand/maykar-logo.*
// y se usa en la bienvenida (components/IntroLoader.js) y al compartir el
// enlace. Si cambias este dibujo, actualiza también app/icon.svg.
export function LogoIcon({ className = "h-8 w-8", variant = "dark" }) {
  const letters = variant === "light" ? "#FFFFFF" : "#0E2D57";
  const paint = "#F47B20"; // naranja de marca: no cambia entre variantes

  return (
    <svg viewBox="0 0 64 52" className={className} role="img" aria-hidden="true">
      {/* M */}
      <path d="M4 38V4h8l6 13 6-13h8v34h-7V17.5l-5.5 11.5h-3L11 17.5V38z" fill={letters} />
      {/* K (el último triángulo rellena la muesca entre los dos brazos) */}
      <path d="M36 4h7v34h-7z M43 19L51 4h8.5L47.5 23z M46 20L60 38h-8.5L41 24z M43 16L49 22.5L43 28z" fill={letters} />
      {/* Pincelada de pintura bajo las letras + gota */}
      <path d="M1 44.5C20 41.5 44 42 63 40.5L62 46C44 48 22 47.5 5 51.5 3 51 1.5 48 1 44.5Z" fill={paint} />
      <circle cx="58" cy="50" r="1.4" fill={paint} />
    </svg>
  );
}

export function LogoMark({ className = "", variant = "dark", tagline = false, size = "md" }) {
  const textColor = variant === "light" ? "text-white" : "text-navy";
  const subColor = variant === "light" ? "text-white/60" : "text-ink-faint";
  const taglineColor = variant === "light" ? "text-white/45" : "text-ink-faint";
  const iconSize = size === "lg" ? "h-12 w-12" : size === "sm" ? "h-7 w-7" : "h-9 w-9";
  const nameSize = size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-lg";

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <LogoIcon className={`${iconSize} shrink-0`} variant={variant} />
      <div className="leading-[1.05]">
        <div className={`font-display ${nameSize} font-bold uppercase tracking-wide ${textColor}`}>
          Maykar
        </div>
        <div className={`-mt-0.5 font-sans text-[0.34em] font-semibold uppercase tracking-[0.28em] ${subColor}`}>
          Professional Painting
        </div>
        {tagline && (
          <div className={`mt-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${taglineColor}`}>
            Quality Spaces. Stronger Lives.
          </div>
        )}
      </div>
    </div>
  );
}
