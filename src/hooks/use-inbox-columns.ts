'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  COLUMN_DEFAULT,
  columnLimits,
  fitColumns,
  parseColumns,
  type InboxColumn,
} from '@/lib/inbox/columns';

const STORAGE_KEY = 'wacrm:inbox:columns';

/**
 * Larguras das colunas da caixa de entrada, salvas neste navegador.
 * Durante o arrasto só a variável CSS muda (`preview`); o estado do React
 * é atualizado ao soltar (`commit`), para não redesenhar a conversa
 * inteira a cada pixel.
 */
export function useInboxColumns(contactOpen: boolean) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(COLUMN_DEFAULT);
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    // Lido depois da montagem para não divergir do HTML do servidor.
    try {
      setWanted(parseColumns(localStorage.getItem(STORAGE_KEY)));
    } catch {
      // localStorage pode falhar em navegação privada.
    }
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setTotal(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const widths = fitColumns(wanted, total, contactOpen);

  const preview = useCallback((column: InboxColumn, width: number) => {
    containerRef.current?.style.setProperty(`--inbox-${column}`, `${width}px`);
  }, []);

  const commit = (column: InboxColumn, width: number) => {
    const next = { ...widths, [column]: width };
    preview(column, width);
    setWanted(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Sem armazenamento, a largura vale até recarregar.
    }
  };

  const resizer = (column: InboxColumn) => ({
    width: widths[column],
    defaultWidth: COLUMN_DEFAULT[column],
    ...columnLimits(
      column,
      column === 'contact' ? widths.list : contactOpen ? widths.contact : 0,
      total
    ),
    onPreview: (width: number) => preview(column, width),
    onCommit: (width: number) => commit(column, width),
  });

  return {
    containerRef,
    style: {
      '--inbox-list': `${widths.list}px`,
      '--inbox-contact': `${widths.contact}px`,
    } as CSSProperties,
    resizer,
  };
}
