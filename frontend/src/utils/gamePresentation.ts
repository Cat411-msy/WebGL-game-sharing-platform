import type { CSSProperties } from 'react';

const palettes = [
  ['#0f766e', '#164e63'],
  ['#1d4ed8', '#312e81'],
  ['#b45309', '#9f1239'],
  ['#4d7c0f', '#166534'],
];

export const fallbackCoverStyle = (id: number, title: string): CSSProperties => {
  const seed = Array.from(title).reduce((total, char) => total + char.charCodeAt(0), id);
  const [from, to] = palettes[Math.abs(seed) % palettes.length];
  return {
    backgroundImage: `linear-gradient(135deg, ${from}, ${to})`,
  };
};

export const normalizePlayInstructions = (value?: string, fallback = '') =>
  value?.trim() || fallback.trim() || '作者暂未填写操作玩法';

export const validatePlayInstructions = (value: string) => {
  const normalized = value.trim();
  if (normalized.length < 10) return '操作玩法至少填写 10 个字';
  if (normalized.length > 2000) return '操作玩法不能超过 2000 个字';
  return '';
};
