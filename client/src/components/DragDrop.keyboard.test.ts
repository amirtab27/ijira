import { describe, expect, it, vi } from 'vitest';
import { directionalCoordinates } from './DragDrop';

const rect = (left: number, top: number, width = 200, height = 100) => ({ left, top, width, height, right: left + width, bottom: top + height });
const setup = (code: string) => {
  const rects = new Map([['a', rect(0, 0)], ['b', rect(300, 0)], ['c', rect(0, 200)]]);
  const containers = { getEnabled: () => ['a', 'b', 'c'].map((id) => ({ id })) };
  const event = { code, preventDefault: vi.fn() } as unknown as KeyboardEvent;
  const context = { active: { id: 'a' }, collisionRect: rect(0, 0), droppableRects: rects, droppableContainers: containers };
  return { event, out: (directionalCoordinates as unknown as (e: KeyboardEvent, a: { context: unknown }) => { x: number; y: number } | undefined)(event, { context }) };
};

describe('keyboard drag jumps between drop targets', () => {
  it('ArrowRight goes to the next column and ArrowDown to the row below, not by pixels', () => {
    expect(setup('ArrowRight').out).toEqual({ x: 300, y: 0 });
    expect(setup('ArrowDown').out).toEqual({ x: 0, y: 200 });
  });
  it('does nothing where there is no target in that direction, and ignores other keys', () => {
    expect(setup('ArrowLeft').out).toBeUndefined();
    expect(setup('ArrowUp').out).toBeUndefined();
    expect(setup('KeyA').out).toBeUndefined();
  });
});
