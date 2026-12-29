import { describe, expect, it } from 'vitest';
import {
  COLUMN_DEFAULT,
  THREAD_MIN,
  columnLimits,
  fitColumns,
  parseColumns,
} from './columns';

describe('fitColumns', () => {
  it('respeita a escolha quando há espaço', () => {
    const wanted = { list: 420, contact: 360 };
    expect(fitColumns(wanted, 1600, true)).toEqual(wanted);
    expect(fitColumns(wanted, null, true)).toEqual(wanted);
  });
  it('encolhe o contato antes da lista para preservar a conversa', () => {
    const fit = fitColumns({ list: 420, contact: 500 }, 1160, true);
    expect(fit).toEqual({ list: 420, contact: 360 });
    expect(1160 - fit.list - fit.contact).toBe(THREAD_MIN);
    expect(fitColumns({ list: 500, contact: 500 }, 1000, true)).toEqual({
      list: 380,
      contact: 240,
    });
  });
  it('com o contato fechado, só a lista disputa espaço', () => {
    expect(fitColumns({ list: 500, contact: 500 }, 1000, false)).toEqual({
      list: 500,
      contact: 500,
    });
  });
  it('nunca passa dos mínimos, mesmo em tela apertada', () => {
    expect(fitColumns(COLUMN_DEFAULT, 780, true)).toEqual({
      list: 260,
      contact: 240,
    });
  });
});

it('columnLimits nunca devolve máximo menor que o mínimo', () => {
  expect(columnLimits('list', 280, 700)).toEqual({ min: 260, max: 260 });
  expect(columnLimits('list', 280, 1600)).toEqual({ min: 260, max: 560 });
});

describe('parseColumns', () => {
  it('usa o padrão sem nada salvo ou com lixo', () => {
    for (const raw of [null, '', 'x{', 'null', '{"list":"a"}'])
      expect(parseColumns(raw)).toEqual(COLUMN_DEFAULT);
  });
  it('lê e limita o que foi salvo', () => {
    expect(parseColumns('{"list":9999,"contact":300}')).toEqual({
      list: 560,
      contact: 300,
    });
  });
});
