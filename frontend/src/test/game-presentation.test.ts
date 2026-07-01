import { describe, expect, it } from 'vitest';
import {
  fallbackCoverStyle,
  normalizePlayInstructions,
} from '../utils/gamePresentation';

describe('game presentation helpers', () => {
  it('uses a deterministic local gradient for missing covers', () => {
    const style = fallbackCoverStyle(16, 'Box World');
    expect(style.backgroundImage).toContain('linear-gradient');
    expect(style.backgroundImage).not.toContain('http');
  });

  it('preserves multiline plain text instructions', () => {
    expect(normalizePlayInstructions('WASD 移动\n空格跳跃', 'fallback')).toBe(
      'WASD 移动\n空格跳跃'
    );
  });
});
