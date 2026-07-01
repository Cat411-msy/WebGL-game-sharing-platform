import { describe, expect, it } from 'vitest';
import { validatePlayInstructions } from '../utils/gamePresentation';

describe('upload play instructions', () => {
  it('requires 10 to 2000 trimmed characters', () => {
    expect(validatePlayInstructions(' 太短 ')).toContain('至少');
    expect(validatePlayInstructions('WASD 移动角色\n鼠标左键进行互动')).toBe('');
    expect(validatePlayInstructions('x'.repeat(2001))).toContain('2000');
  });
});
