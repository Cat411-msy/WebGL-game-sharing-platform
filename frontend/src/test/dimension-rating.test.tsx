import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DimensionRating } from '../components/DimensionRating';

describe('DimensionRating', () => {
  it('announces the dimension and selects a star value', async () => {
    const onChange = vi.fn();
    render(<DimensionRating label="玩法创意" value={0} onChange={onChange} />);
    expect(screen.getByRole('group', { name: '玩法创意' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '玩法创意 4 星' }));
    expect(onChange).toHaveBeenCalledWith(4);
  });
});
