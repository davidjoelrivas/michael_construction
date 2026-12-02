"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// Bienvenida de marca — se muestra una vez por pestaña (sessionStorage), no
// en cada navegación interna (este componente vive en el layout raíz, que no
// se vuelve a montar entre páginas). Un rodillo de pintura recorre la pantalla
// de izquierda a derecha "pintando" el logo real del cliente: primero el
// pintor en la escalera y la casa, y al final la M y la K con el nombre.
//
// Respeta prefers-reduced-motion (no se muestra en absoluto), no aparece en
// el panel admin y se puede saltar tocando la pantalla.
//
// El arte original del cliente es un JPG con fondo blanco. En vez de recortarlo
// (la casa amarilla queda detrás de las letras y se vería raro), se mezcla con
// mix-blend-mode: multiply sobre un fondo de color suave: el blanco desaparece
// y el logo queda "flotando", sin marco ni tarjeta.
const LOGO_WEBP = "/brand/maykar-logo.webp";
const LOGO_PNG = "/brand/maykar-logo.png";
const WIPE_MS = 1300;
const HOLD_MS = 900; // tiempo que se queda el logo completo antes de salir
const FADE_MS = 380;
const GIVE_UP_MS = 3000; // si la imagen no carga, no bloqueamos el sitio

export default function IntroLoader({ businessName }) {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [fading, setFading] = useState(false);
  const imgRef = useRef(null);
  const timers = useRef([]);
  const finished = useRef(false);

  const later = useCallback((fn, ms) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setFading(true);
    later(() => {
      setVisible(false);
      try {
        sessionStorage.setItem("mc_intro_shown", "1");
      } catch {
        /* no-op */
      }
    }, FADE_MS);
  }, [later]);

  // 1) ¿Hay que mostrarla?
  useEffect(() => {
    // No mostrar en el panel admin — la cortina es para la experiencia del
    // visitante público, no para Michael entrando a trabajar.
    if (pathname?.startsWith("/admin")) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let alreadyShown = false;
    try {
      alreadyShown = sessionStorage.getItem("mc_intro_shown") === "1";
    } catch {
      // sessionStorage puede fallar en navegación privada — en ese caso
      // simplemente se muestra la intro (no es crítico).
    }
    if (prefersReduced || alreadyShown) return;

    setVisible(true);
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) Arranca la animación cuando el logo ya cargó (si no, el rodillo
  //    pasaría sobre una pantalla vacía). Si nunca carga, se abandona.
  useEffect(() => {
    if (!visible) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setReady(true);
    later(() => {
      if (!finished.current) finish();
    }, GIVE_UP_MS);
  }, [visible, later, finish]);

  // 3) Cuando arrancó, programa la salida.
  useEffect(() => {
    if (!ready) return;
    later(finish, 150 + WIPE_MS + HOLD_MS);
  }, [ready, later, finish]);

  if (!visible) return null;

  const ease = "cubic-bezier(0.65, 0.05, 0.25, 1)";
  const run = (name) => (ready ? `${name} ${WIPE_MS}ms 150ms ${ease} both` : "none");

  return (
    <div
      aria-hidden="true"
      onClick={finish}
      className={`fixed inset-0 z-[100] flex cursor-pointer items-center justify-center transition-opacity ${
        fading ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{
        transitionDuration: `${FADE_MS}ms`,
        // Fondo azul grisáceo suave (del cielo y el techo del logo). El centro
        // más claro hace que el logo "respire" y no se vea cargado.
        background: "radial-gradient(ellipse at 50% 42%, #F1F4FA 0%, #DCE4F0 55%, #C6D3E6 100%)",
      }}
    >
      {/* IMPORTANTE: este contenedor NO debe tener transform/opacity/filter.
          Eso crea un grupo de composición aislado y el mix-blend-mode del
          logo dejaría de mezclarse con el fondo (volvería a verse el blanco
          del JPG como un rectángulo). La animación de entrada va en la imagen. */}
      <div className="relative w-[min(78vw,400px)]" style={{ aspectRatio: "500 / 423" }}>
        {/* Logo: se revela de izquierda a derecha, siguiendo al rodillo. */}
        <picture>
          <source srcSet={LOGO_WEBP} type="image/webp" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={LOGO_PNG}
            alt=""
            width="500"
            height="423"
            decoding="async"
            onLoad={() => setReady(true)}
            className="block h-full w-full select-none"
            draggable={false}
            style={{
              clipPath: "inset(0 100% 0 0)",
              // "multiply": el blanco del JPG original se vuelve transparente
              // sobre el fondo de color; los colores del logo se conservan.
              mixBlendMode: "multiply",
              animation: ready ? `${run("introWipe")}, introLift 900ms ${ease} both` : "none",
            }}
          />
        </picture>

        {/* Borde húmedo del rodillo: franja de pintura rosa→azul (los colores
            de la pincelada del logo) que viaja con el borde de la revelación. */}
        <div
          className="pointer-events-none absolute inset-y-0 w-9 mix-blend-multiply"
          style={{
            left: "-4%",
            opacity: 0,
            background:
              "linear-gradient(90deg, rgba(229,37,140,0), rgba(229,37,140,0.55) 42%, rgba(59,130,246,0.5) 72%, rgba(59,130,246,0))",
            filter: "blur(1.5px)",
            // Movimiento y fundido van en animaciones SEPARADAS: el movimiento
            // tiene solo dos keyframes para compartir exactamente la misma
            // curva que la revelación del logo (con paradas intermedias la
            // curva se aplica por tramos y el rodillo se desfasa del borde).
            animation: ready
              ? `introRollerMove ${WIPE_MS}ms 150ms ${ease} both, introRollerFade ${WIPE_MS}ms 150ms linear both`
              : "none",
          }}
        />
      </div>

      <span className="sr-only">{businessName}</span>

      <style jsx global>{`
        @keyframes introWipe {
          from { clip-path: inset(0 100% 0 0); }
          to   { clip-path: inset(0 0 0 0); }
        }
        @keyframes introRollerMove {
          from { left: 0%; transform: translateX(-100%); }
          to   { left: 100%; transform: translateX(-100%); }
        }
        @keyframes introRollerFade {
          0%   { opacity: 0; }
          10%  { opacity: 1; }
          88%  { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes introLift {
          from { transform: translateY(8px) scale(0.97); }
          to   { transform: translateY(0) scale(1); }
        }
      `}</style>
    </div>
  );
}
