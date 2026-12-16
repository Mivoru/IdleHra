import { describe, expect, it } from 'vitest';
import { owedPet, pruneClosed } from '../src/lib/ui/petWindow';

const pet = (Id: string, Unseen: boolean, PendingDuplicates: number) => ({ Id, Owned: true, Unseen, PendingDuplicates });

describe('the pet window', () => {
  it('a closed window stays hidden while the server still owes it (markPetSeen in flight)', () => {
    const closed = new Set(['pet_hugin']);
    const pets = [pet('pet_hugin', true, 0)];
    expect(owedPet(pets, pruneClosed(pets, closed))).toBeNull();
  });

  it('the same pet found again opens a window once the server saw the first close', () => {
    let closed: ReadonlySet<string> = new Set(['pet_hugin']);
    // The server's answer to markPetSeen: nothing owed.
    closed = pruneClosed([pet('pet_hugin', false, 0)], closed);
    expect(closed.size).toBe(0);
    // Later in the same session: a duplicate.
    const later = [pet('pet_hugin', false, 1)];
    expect(owedPet(later, pruneClosed(later, closed))?.Id).toBe('pet_hugin');
  });

  it('returns the same set when nothing changes, so an effect does not loop', () => {
    const closed = new Set(['pet_hugin']);
    expect(pruneClosed([pet('pet_hugin', false, 2)], closed)).toBe(closed);
    const empty = new Set<string>();
    expect(pruneClosed([], empty)).toBe(empty);
  });

  it('ignores pets not owned', () => {
    expect(owedPet([{ Id: 'x', Owned: false, Unseen: true, PendingDuplicates: 0 }], new Set())).toBeNull();
  });
});
