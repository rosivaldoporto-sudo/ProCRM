import { useId } from "react";

import { cn } from "@/lib/utils";

// Roseta de guilhochê: o traço decorativo da identidade. Um único fio,
// calculado ao carregar o módulo, é repetido em voltas giradas; assim o
// desenho fica liso sem pesar no HTML.
const PETALAS = 6;
const ONDA = 0.3;
const VOLTAS = 18;
const PASSOS = 240;

const FIO = Array.from({ length: PASSOS + 1 }, (_, i) => {
  const t = (i / PASSOS) * Math.PI * 2;
  const r =
    96 *
    (1 - ONDA + ONDA * Math.cos(PETALAS * t) * 0.9) *
    (0.8 + 0.2 * Math.cos((PETALAS + 3) * t));
  return `${i ? "L" : "M"}${(100 + r * Math.cos(t)).toFixed(1)} ${(100 + r * Math.sin(t)).toFixed(1)}`;
}).join("");

/** Fundo decorativo; o elemento pai precisa ser `relative overflow-hidden`. */
export function Roseta({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -z-10 text-success opacity-20",
        className,
      )}
    >
      <defs>
        <path
          id={id}
          d={FIO}
          fill="none"
          stroke="currentColor"
          strokeWidth={0.3}
        />
      </defs>
      {Array.from({ length: VOLTAS }, (_, i) => (
        <use
          key={i}
          href={`#${id}`}
          transform={`rotate(${(i * 360) / VOLTAS / 3} 100 100)`}
        />
      ))}
    </svg>
  );
}
