import { isLinkRequest, OAuthStateStore } from './oauth-state.store';

describe('OAuthStateStore', () => {
  const store = new OAuthStateStore();
  const start = (query = {}) => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    let state = '';
    store.store({ query, res } as any, {}, (_error, value) => (state = value!));
    return { state, cookie: res.cookie.mock.calls[0][1] as string, res };
  };
  const verify = (cookie: string | undefined, state: unknown) => {
    let accepted: boolean | undefined;
    const req = { cookies: { oauth_state: cookie }, res: { clearCookie: jest.fn() } };
    store.verify(req as any, state, (_error, ok) => (accepted = ok));
    return accepted;
  };

  it('accepts only the browser that started the sign-in', () => {
    const { state, cookie } = start();
    expect(verify(cookie, state)).toBe(true);
    expect(verify(undefined, state)).toBe(false);
    expect(verify(start().cookie, state)).toBe(false);
    expect(verify(undefined, undefined)).toBe(false);
  });

  it('remembers that the user wants to connect Google', () => {
    expect(isLinkRequest({ query: { state: start({ link: '1' }).state } } as any)).toBe(true);
    expect(isLinkRequest({ query: { state: start().state } } as any)).toBe(false);
  });
});
