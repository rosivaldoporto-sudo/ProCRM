import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// --- Scenario knobs the mock reads -----------------------------------------
// `mockUser`         — what getUser() resolves to (a refreshed session ⇒ user,
//                      or null for the logged-out path).
// `refreshedCookies` — cookies Supabase writes via setAll() during getUser(),
//                      i.e. the freshly *rotated* auth token. The whole point
//                      of the test is that these must survive onto whatever
//                      response the proxy returns — including redirects.
let mockUser: { id: string; factors?: Array<{ status: string }> } | null = null;
// `mockAal`  — assurance level carried by the session's access token.
// `mockRole` — account_role returned by the profiles lookup.
let mockAal = 'aal1';
let mockRole = 'owner';
const accessToken = () =>
  `h.${Buffer.from(JSON.stringify({ aal: mockAal })).toString('base64url')}.s`;
let refreshedCookies: Array<{
  name: string;
  value: string;
  options: Record<string, unknown>;
}> = [];

vi.mock('@supabase/ssr', () => ({
  createServerClient: (
    _url: string,
    _key: string,
    opts: {
      cookies: { setAll: (c: typeof refreshedCookies) => void };
    }
  ) => ({
    auth: {
      // Mirrors real auth-js: an expired access token is transparently
      // refreshed inside getUser(), which rotates the refresh token and
      // pushes the new cookies through setAll() before resolving.
      getUser: async () => {
        if (refreshedCookies.length) opts.cookies.setAll(refreshedCookies);
        return { data: { user: mockUser } };
      },
      getSession: async () => ({
        data: { session: { access_token: accessToken() } },
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { account_role: mockRole } }),
        }),
      }),
    }),
  }),
}));

// Imported after the mock is registered.
const { proxy } = await import('./proxy');

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  mockUser = null;
  mockAal = 'aal1';
  mockRole = 'owner';
  refreshedCookies = [];
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

const ROTATED = {
  name: 'sb-test-auth-token',
  value: 'rotated-refresh-token',
  options: { path: '/', httpOnly: true },
};

describe('proxy — refreshed auth cookies survive redirects', () => {
  it('carries the rotated token when redirecting a signed-in user off /entrar', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await proxy(new NextRequest('https://app.test/entrar'));

    // Redirect to /painel…
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/painel');
    // …and the rotated cookie MUST ride along, otherwise the browser keeps
    // replaying the now-consumed refresh token and the session wedges until
    // the user manually clears cookies.
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('carries the rotated token when redirecting an unauth user to /entrar', async () => {
    mockUser = null;
    // Even on the logged-out path getUser() may emit cookie writes (e.g.
    // clearing a dead session); those must not be dropped on the redirect.
    refreshedCookies = [{ ...ROTATED, value: 'cleared' }];

    const res = await proxy(new NextRequest('https://app.test/painel'));

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/entrar');
    expect(res.cookies.get(ROTATED.name)?.value).toBe('cleared');
  });

  it('redirects a signed-in user with an invite token to /convite/<token>', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await proxy(
      new NextRequest('https://app.test/entrar?invite=abc123')
    );

    expect(res.headers.get('location')).toContain('/convite/abc123');
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it('passes through (no redirect) for a signed-in user on a protected page', async () => {
    mockUser = { id: 'user-1' };
    refreshedCookies = [ROTATED];

    const res = await proxy(new NextRequest('https://app.test/painel'));

    // No redirect — the normal NextResponse.next() already carries cookies.
    expect(res.headers.get('location')).toBeNull();
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });
});

describe('proxy — protected pages', () => {
  it.each([
    '/painel',
    '/avisos',
    '/formularios',
    '/formularios/agenda',
    '/configuracoes',
    '/verificacao',
  ])(
    'sends a logged-out visitor from %s to /entrar',
    async (path) => {
      const res = await proxy(new NextRequest(`https://app.test${path}`));

      expect(res.status).toBe(307);
      expect(new URL(res.headers.get('location')!).pathname).toBe('/entrar');
    }
  );

  it.each(['/f/meu-form', '/fluxos-publicos', '/convite/abc', '/entrar'])(
    'leaves public path %s alone',
    async (path) => {
      const res = await proxy(new NextRequest(`https://app.test${path}`));

      expect(res.status).toBe(200);
    }
  );
});

describe('proxy — two-factor verification', () => {
  const enrolled = { id: 'user-1', factors: [{ status: 'verified' }] };

  it.each(['/painel?aba=1', '/convite/abc', '/reset-password'])(
    'asks for the code before %s when the session only has the password',
    async (path) => {
      mockUser = enrolled;
      refreshedCookies = [ROTATED];
      const res = await proxy(new NextRequest(`https://app.test${path}`));

      const location = new URL(res.headers.get('location')!);
      expect(location.pathname).toBe('/verificacao');
      expect(location.searchParams.get('next')).toBe(path);
      expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
    }
  );

  it('blocks private APIs but keeps public and integration ones open', async () => {
    mockUser = enrolled;
    const status = async (path: string) =>
      (await proxy(new NextRequest(`https://app.test${path}`))).status;

    expect(await status('/api/account/members')).toBe(403);
    expect(await status('/api/v1/capi/events')).toBe(403);
    expect(await status('/api/public/forms/x')).toBe(200);
    expect(await status('/api/v1/contacts')).toBe(200);
  });

  it('lets a verified session through and never loops on /verificacao', async () => {
    mockUser = enrolled;
    const page = await proxy(new NextRequest('https://app.test/verificacao'));
    expect(page.status).toBe(200);

    mockAal = 'aal2';
    const res = await proxy(new NextRequest('https://app.test/painel'));
    expect(res.status).toBe(200);
  });

  it('treats an unfinished enrollment as not enrolled', async () => {
    mockUser = { id: 'user-1', factors: [{ status: 'unverified' }] };
    const res = await proxy(new NextRequest('https://app.test/painel'));
    expect(res.status).toBe(200);
  });

  it.each([
    ['owner', 'true', 307],
    ['admin', 'true', 307],
    ['agent', 'true', 200],
    ['owner', '', 200],
  ])(
    'role %s without a device, REQUIRE_ADMIN_MFA=%s → %i',
    async (role, flag, expected) => {
      vi.stubEnv('REQUIRE_ADMIN_MFA', flag);
      mockUser = { id: 'user-1' };
      mockRole = role;
      const res = await proxy(new NextRequest('https://app.test/painel'));
      expect(res.status).toBe(expected);
    }
  );
});

describe('proxy — CAPTCHA frame', () => {
  const csp = async (path: string) =>
    (await proxy(new NextRequest(`https://app.test${path}`))).headers.get(
      'content-security-policy'
    );

  it('only allows the Turnstile frame when the site key is set', async () => {
    expect(await csp('/entrar')).toContain("frame-src 'none'");
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '1x0');
    expect(await csp('/entrar')).toContain(
      'frame-src https://challenges.cloudflare.com'
    );
    expect(await csp('/f/meu-form')).toContain(
      'frame-src https://*.facebook.com'
    );
  });
});

describe('proxy — API request hardening', () => {
  it('rejects a cross-site browser mutation before it reaches a route', async () => {
    const res = await proxy(
      new NextRequest('https://app.test/api/contacts/123/tags', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site',
        },
      })
    );

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: 'Forbidden request origin',
    });
  });

  it('allows a same-origin browser mutation', async () => {
    mockUser = { id: 'user-1' };
    const res = await proxy(
      new NextRequest('https://app.test/api/contacts/123/tags', {
        method: 'POST',
        headers: {
          origin: 'https://app.test',
          'sec-fetch-site': 'same-origin',
        },
      })
    );

    expect(res.status).toBe(200);
  });

  it('rejects an oversized declared API body', async () => {
    const res = await proxy(
      new NextRequest('https://app.test/api/contacts/123/tags', {
        method: 'POST',
        headers: {
          origin: 'https://app.test',
          'content-length': String(2 * 1024 * 1024 + 1),
        },
      })
    );

    expect(res.status).toBe(413);
  });

  it('keeps cookie-authenticated /api/v1/capi behind the origin check', async () => {
    const res = await proxy(
      new NextRequest('https://app.test/api/v1/capi/qualified-lead', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site',
        },
      })
    );

    expect(res.status).toBe(403);
  });

  it('does not apply browser-origin checks to bearer-authenticated /api/v1', async () => {
    const res = await proxy(
      new NextRequest('https://app.test/api/v1/messages', {
        method: 'POST',
        headers: { origin: 'https://integration.example' },
      })
    );

    expect(res.status).toBe(200);
  });

  it('does not apply browser-origin checks to signed external webhooks', async () => {
    const res = await proxy(
      new NextRequest('https://app.test/api/uazapi/webhook/account-id', {
        method: 'POST',
      })
    );

    expect(res.status).toBe(200);
  });
});
