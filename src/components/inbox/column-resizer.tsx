'use client';

import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

interface ColumnResizerProps {
  label: string;
  hint: string;
  /** Lado em que está a coluna redimensionada. */
  side: 'left' | 'right';
  width: number;
  defaultWidth: number;
  min: number;
  max: number;
  onPreview: (width: number) => void;
  onCommit: (width: number) => void;
}

const KEY_STEP = 16;

/**
 * Divisória arrastável entre duas colunas (só em telas grandes). Também
 * responde às setas do teclado, e dois cliques voltam ao tamanho padrão.
 */
export function ColumnResizer({
  label,
  hint,
  side,
  width,
  defaultWidth,
  min,
  max,
  onPreview,
  onCommit,
}: ColumnResizerProps) {
  const drag = useRef<{ x: number; from: number; last: number } | null>(null);
  const direction = side === 'left' ? 1 : -1;
  const clamp = (value: number) =>
    Math.round(Math.min(Math.max(value, min), max));

  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, from: width, last: width };
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const next = clamp(d.from + (e.clientX - d.x) * direction);
    if (next === d.last) return;
    d.last = next;
    onPreview(next);
  };

  // Também cobre arrasto interrompido (troca de janela, toque cancelado).
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (d && d.last !== d.from) onCommit(d.last);
  };

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const next =
      e.key === 'ArrowRight'
        ? width + KEY_STEP * direction
        : e.key === 'ArrowLeft'
          ? width - KEY_STEP * direction
          : e.key === 'Home'
            ? min
            : e.key === 'End'
              ? max
              : null;
    if (next === null) return;
    e.preventDefault();
    onCommit(clamp(next));
  };

  return (
    <div className="relative z-10 hidden w-0 shrink-0 lg:block">
      {/* A área de toque avança para a direita da linha: à esquerda ficam
          as barras de rolagem da lista e da conversa. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        aria-valuenow={width}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={0}
        title={hint}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onLostPointerCapture={end}
        onDoubleClick={() => onCommit(clamp(defaultWidth))}
        onKeyDown={key}
        className="group absolute inset-y-0 -left-1 w-3 cursor-col-resize touch-none outline-none select-none"
      >
        <span className="group-hover:bg-primary/40 group-focus-visible:bg-primary group-active:bg-primary absolute inset-y-0 left-[3px] w-0.5 bg-transparent transition-colors" />
        <span className="border-border bg-card group-hover:border-primary/40 group-focus-visible:border-primary group-active:border-primary absolute top-1/2 left-0 flex h-9 w-2 -translate-y-1/2 items-center justify-center rounded-full border transition-colors">
          <span className="bg-muted-foreground/60 h-4 w-px" />
        </span>
      </div>
    </div>
  );
}
