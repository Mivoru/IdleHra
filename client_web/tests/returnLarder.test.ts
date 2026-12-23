import { describe, expect, it } from 'vitest';
import { returnLarderLine } from '../src/lib/ui/returnLarder';

const FIELD_MOUSE = 91;
const POND = 3001;

describe('what the return card says about food', () => {
  it('points a character sent fishing at the catch, not back at the river', () => {
    const line = returnLarderLine(0, POND, 49_105);
    expect(line.text).toMatch(/in your chest/);
    expect(line.text).not.toMatch(/without healing/);
    expect(line.tone).toBe('plain');
  });

  it('warns a character fighting on an empty larder, and names food it already has', () => {
    expect(returnLarderLine(0, FIELD_MOUSE, 200)).toMatchObject({ tone: 'warn' });
    expect(returnLarderLine(0, FIELD_MOUSE, 200).text).toMatch(/without healing.*in your chest/);
    expect(returnLarderLine(0, FIELD_MOUSE, 0).text).toMatch(/Fish, then load/);
  });

  it('claims nothing about the chest before it is known', () => {
    expect(returnLarderLine(0, POND, null).text).not.toMatch(/chest/);
    expect(returnLarderLine(0, FIELD_MOUSE, null).text).toMatch(/Fish, then load/);
  });

  it('only counts the bites when there are some', () => {
    expect(returnLarderLine(40, FIELD_MOUSE, 0)).toEqual({ text: 'Larder: 40 bites left.', tone: 'plain' });
  });
});
