import { describe, expect, it } from 'vitest';
import { notesFor } from './WhatsNew';

describe('notesFor ("Qué cambió", audit 2026-12-05 PRD-2)', () => {
  it('shows the notes once the app moves to a MINOR that has them', () => {
    expect(notesFor('1.38.0', '1.37.3')).toHaveLength(3);
    expect(notesFor('1.38.2', '1.37.3')).toHaveLength(3);
  });
  it('nothing for a first open, a PATCH or a MINOR without notes', () => {
    expect(notesFor('1.38.0', null)).toBeNull();
    expect(notesFor('1.38.1', '1.38.0')).toBeNull();
    expect(notesFor('1.99.0', '1.98.0')).toBeNull();
  });
  it('someone who skipped a MINOR also gets its notes, newest first, at most 4 (audit 2026-12-09)', () => {
    const notes = notesFor('1.39.2', '1.37.3');
    expect(notes).toHaveLength(4);
    expect(notes).toEqual(['whatsNew.v139a', 'whatsNew.v138a', 'whatsNew.v139b', 'whatsNew.v138b']);
  });
  it('from 1.40 to 1.44 every skipped MINOR gets its first line (audit 2026-12-11, PRD-1)', () => {
    expect(notesFor('1.44.2', '1.40.1')).toEqual(['whatsNew.v144a', 'whatsNew.v143a', 'whatsNew.v142a', 'whatsNew.v141a']);
  });
});
