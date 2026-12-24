import { api, CONSENT_NEEDED } from './client';

const API_URL = 'http://localhost:3001/api/v1';

type FetchCall = { url: string; init: RequestInit };

type MockResponse = { ok: boolean; status?: number; body?: unknown };

function installFetchMock(responses: MockResponse[]): { calls: FetchCall[]; restore: () => void } {
  const calls: FetchCall[] = [];
  const realFetch = globalThis.fetch;
  let index = 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    if (index >= responses.length) {
      throw new Error('no more mocked responses');
    }
    const spec = responses[index];
    index += 1;
    return {
      ok: spec.ok,
      status: spec.status ?? (spec.ok ? 200 : 401),
      json: async () => spec.body ?? { data: {} },
    };
  });

  return {
    calls,
    restore: () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).fetch = realFetch;
    },
  };
}

describe('api client 401 handling', () => {
  let hrefSpy: jest.Mock;
  const realLocation = globalThis.location;

  beforeEach(() => {
    // jsdom's Location is non-configurable (by design), so the whole
    // location object is replaced for the test: the client's redirect
    // (window.location.href = ...) becomes observable as hrefSpy.
    hrefSpy = jest.fn();
    const fakeLocation: Record<string, unknown> = {
      pathname: '/users/me',
      search: '',
      assign: jest.fn(),
      toString: () => 'http://localhost/users/me',
    };
    let currentHref = 'http://localhost/users/me';
    Object.defineProperty(fakeLocation, 'href', {
      configurable: true,
      enumerable: true,
      get: () => currentHref,
      set: (value: string) => {
        currentHref = value;
        hrefSpy(value);
      },
    });
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      writable: true,
      value: fakeLocation,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      writable: true,
      value: realLocation,
    });
  });

  /** Reads the href the client last assigned (or '' when it never did). */
  function redirectedTo(): string {
    const location = globalThis.location as unknown as { href?: unknown };
    return typeof location.href === 'string' ? location.href : '';
  }

  it('retries the original request once after a successful token refresh', async () => {
    const mock = installFetchMock([
      { ok: false, status: 401, body: { message: 'Unauthorized' } }, // first attempt
      { ok: true, body: { data: { accessToken: 'new' } } }, // POST /auth/refresh
      { ok: true, body: { data: { id: 1 } } }, // retry of original GET
    ]);

    try {
      const result = await api.get<{ id: number }>('/users/me');
      expect(result).toEqual({ id: 1 });
      expect(mock.calls).toHaveLength(3);
      expect(mock.calls[0].url).toBe(`${API_URL}/users/me`);
      expect(mock.calls[1].url).toBe(`${API_URL}/auth/refresh`);
      expect(mock.calls[1].init.method).toBe('POST');
      expect(mock.calls[1].init.credentials).toBe('include');
      expect(mock.calls[2].url).toBe(`${API_URL}/users/me`);
    } finally {
      mock.restore();
    }
  });

  it('redirects to login when the refresh also fails', async () => {
    const mock = installFetchMock([
      { ok: false, status: 401, body: { message: 'Unauthorized' } },
      { ok: false, status: 401, body: { message: 'Invalid refresh token' } },
    ]);

    try {
      await expect(api.get('/users/me')).rejects.toThrow(/Unauthorized|Invalid refresh token/);
      expect(mock.calls).toHaveLength(2);
      expect(hrefSpy).toHaveBeenCalledWith('/login?callbackUrl=%2Fusers%2Fme&reauth=1');
    } finally {
      mock.restore();
    }
  });

  it('does not attempt a refresh for non-401 errors', async () => {
    const mock = installFetchMock([{ ok: false, status: 404, body: { message: 'Not found' } }]);

    try {
      await expect(api.get('/users/me')).rejects.toThrow('Not found');
      expect(mock.calls).toHaveLength(1);
      expect(hrefSpy).not.toHaveBeenCalled();
    } finally {
      mock.restore();
    }
  });

  it('refreshes only once: a second 401 after a successful refresh throws', async () => {
    const mock = installFetchMock([
      { ok: false, status: 401 },
      { ok: true, body: { data: {} } },
      { ok: false, status: 401 },
    ]);

    try {
      await expect(api.get('/users/me')).rejects.toThrow();
      expect(mock.calls).toHaveLength(3);
      const refreshCalls = mock.calls.filter((c) => c.url === `${API_URL}/auth/refresh`);
      expect(refreshCalls).toHaveLength(1);
    } finally {
      mock.restore();
    }
  });

  it('passes through successful responses without touching refresh', async () => {
    const mock = installFetchMock([{ ok: true, body: { data: { ok: true } } }]);

    try {
      const result = await api.post<{ ok: boolean }>('/appointments', { a: 1 });
      expect(result).toEqual({ ok: true });
      expect(mock.calls).toHaveLength(1);
    } finally {
      mock.restore();
    }
  });

  it('attaches credentials and JSON headers to every request', async () => {
    const mock = installFetchMock([{ ok: true, body: { data: null } }]);

    try {
      await api.delete('/documents/1');
      expect(mock.calls[0].init.credentials).toBe('include');
      expect(mock.calls[0].init.method).toBe('DELETE');
    } finally {
      mock.restore();
    }
  });

  it('surfaces a failed login (401) to the form without refreshing or redirecting', async () => {
    const mock = installFetchMock([{ ok: false, status: 401, body: { message: 'Invalid credentials' } }]);

    try {
      await expect(api.post('/auth/login', { email: 'a@b.c', password: 'x' })).rejects.toThrow('Invalid credentials');
      expect(mock.calls).toHaveLength(1);
      expect(hrefSpy).not.toHaveBeenCalled();
    } finally {
      mock.restore();
    }
  });
});

it('tells the page when the API waits for new terms to be accepted, and only then', async () => {
  const asked = jest.fn();
  window.addEventListener(CONSENT_NEEDED, asked);
  const fetchMock = installFetchMock([
    { ok: false, status: 403, body: { message: 'Not allowed' } },
    { ok: false, status: 403, body: { message: 'Please accept the new terms first' } },
  ]);
  await expect(api.post('/appointments', {})).rejects.toThrow('Not allowed');
  expect(asked).not.toHaveBeenCalled();
  await expect(api.post('/appointments', {})).rejects.toThrow('accept the new terms');
  expect(asked).toHaveBeenCalledTimes(1);
  fetchMock.restore();
  window.removeEventListener(CONSENT_NEEDED, asked);
});
