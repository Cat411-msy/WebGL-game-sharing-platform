import { beforeEach, describe, expect, it } from 'vitest';
import { AUTH_SESSION_INVALIDATED_EVENT, handleAuthError } from '../api';

describe('API authorization failures', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('token', 'expired');
    localStorage.setItem('user', '{"id":1}');
  });

  it('clears an expired session and redirects to login', () => {
    window.history.replaceState({}, '', '/admin');
    let invalidated = false;
    window.addEventListener(AUTH_SESSION_INVALIDATED_EVENT, () => {
      invalidated = true;
    }, { once: true });

    handleAuthError(401);

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(invalidated).toBe(true);
    expect(window.location.pathname).toBe('/login');
    expect(window.location.search).toBe('?reason=session-expired');
  });

  it('redirects forbidden protected pages to home without deleting the session', () => {
    window.history.replaceState({}, '', '/admin');

    handleAuthError(403);

    expect(localStorage.getItem('token')).toBe('expired');
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?reason=forbidden');
  });
});
