import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

describe('frontend test runner', () => {
  it('renders React content in jsdom', () => {
    render(<div>test runner ready</div>);
    expect(screen.getByText('test runner ready')).toBeInTheDocument();
  });
});
