import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  createDefaultPortfolioDoc,
  createEmptyCareerProfile,
  SCHEMA_VERSION,
} from '@signalfolio/schema';
import type { DatabaseContext } from '../db/client.js';
import {
  auditLog,
  careerProfiles,
  portfolios,
  profiles,
  sessions,
  templates,
  users,
} from '../db/schema.js';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from './crypto.js';
import { SESSION_COOKIE_NAME, type AppEnv } from './middleware.js';

const RegisterSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
  intakeRole: z.enum(['student', 'developer', 'designer', 'job_seeker']).default('developer'),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const RESERVED_HANDLES = new Set([
  'www',
  'api',
  'app',
  'admin',
  'root',
  'support',
  'mail',
  'docs',
  'status',
  'login',
  'signup',
  'localhost',
]);

function slugifyHandle(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  if (!base || RESERVED_HANDLES.has(base)) {
    return `user-${generateOpaqueToken(4).toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  }
  return base;
}

class SimpleRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly maxAttempts = 25,
    private readonly windowMs = 5 * 60 * 1000,
  ) {}

  check(key: string): boolean {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (existing.count >= this.maxAttempts) {
      return false;
    }
    existing.count += 1;
    return true;
  }
}

export function createAuthRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const limiter = new SimpleRateLimiter();

  async function issueSession(c: Context<AppEnv>, userId: string) {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await dbCtx.db.insert(sessions).values({
      userId,
      tokenHash,
      expiresAt,
    });

    const isHttps = c.req.header('x-forwarded-proto') === 'https';
    setCookie(c, SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: isHttps,
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });
  }

  router.post('/register', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (!limiter.check(`reg:${email}`)) {
      return c.json({ error: 'rate_limited', message: 'Too many attempts. Try again shortly.' }, 429);
    }

    const existing = await dbCtx.db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      return c.json({ error: 'email_taken', message: 'An account with that email already exists.' }, 409);
    }

    const passwordHash = hashPassword(parsed.data.password);
    const [createdUser] = await dbCtx.db
      .insert(users)
      .values({
        email,
        passwordHash,
        name: parsed.data.name.trim(),
        isDemo: false,
      })
      .returning();

    if (!createdUser) {
      return c.json({ error: 'internal_error' }, 500);
    }

    let handle = slugifyHandle(parsed.data.name);
    const handleTaken = await dbCtx.db
      .select()
      .from(profiles)
      .where(eq(profiles.handle, handle))
      .limit(1);
    if (handleTaken.length > 0) {
      handle = `${handle}-${generateOpaqueToken(3).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)}`;
    }

    await dbCtx.db.insert(profiles).values({
      userId: createdUser.id,
      handle,
      displayName: createdUser.name,
      plan: 'free',
      intakeRole: parsed.data.intakeRole,
    });

    const initialProfile = createEmptyCareerProfile(createdUser.name, email);
    const [careerProfile] = await dbCtx.db
      .insert(careerProfiles)
      .values({
        userId: createdUser.id,
        doc: initialProfile,
        schemaVersion: SCHEMA_VERSION,
      })
      .returning();

    const defaultTemplate = await dbCtx.db
      .select()
      .from(templates)
      .where(eq(templates.key, 'constellation'))
      .limit(1);

    if (careerProfile) {
      await dbCtx.db.insert(portfolios).values({
        userId: createdUser.id,
        careerProfileId: careerProfile.id,
        title: `${createdUser.name} Portfolio`,
        subdomain: handle,
        templateId: defaultTemplate[0]?.id ?? null,
        draftDoc: createDefaultPortfolioDoc(`${createdUser.name} Portfolio`, 'constellation'),
        settings: { qualityOverride: 'auto', enable3D: true },
        status: 'draft',
      });
    }

    await dbCtx.db.insert(auditLog).values({
      userId: createdUser.id,
      action: 'auth.register',
      target: createdUser.id,
      meta: { intakeRole: parsed.data.intakeRole },
    });

    await issueSession(c, createdUser.id);

    return c.json(
      {
        user: {
          id: createdUser.id,
          email: createdUser.email,
          name: createdUser.name,
          handle,
          plan: 'free',
          intakeRole: parsed.data.intakeRole,
          isDemo: false,
        },
      },
      201,
    );
  });

  router.post('/login', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (!limiter.check(`login:${email}`)) {
      return c.json({ error: 'rate_limited', message: 'Too many login attempts. Wait 5 minutes.' }, 429);
    }

    const found = await dbCtx.db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = found[0];
    if (!user || user.deletedAt || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return c.json({ error: 'invalid_credentials', message: 'Invalid email or password.' }, 401);
    }

    const prof = await dbCtx.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    await issueSession(c, user.id);

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        handle: prof[0]?.handle ?? 'user',
        plan: prof[0]?.plan ?? 'free',
        intakeRole: prof[0]?.intakeRole ?? 'developer',
        isDemo: user.isDemo,
      },
    });
  });

  router.post('/demo', async (c) => {
    const demoUsers = await dbCtx.db
      .select()
      .from(users)
      .where(eq(users.email, 'demo@signalfolio.local'))
      .limit(1);
    const demoUser = demoUsers[0];
    if (!demoUser) {
      return c.json(
        { error: 'demo_unavailable', message: 'Demo account has not been seeded yet.' },
        404,
      );
    }
    const prof = await dbCtx.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, demoUser.id))
      .limit(1);

    await issueSession(c, demoUser.id);

    return c.json({
      user: {
        id: demoUser.id,
        email: demoUser.email,
        name: demoUser.name,
        handle: prof[0]?.handle ?? 'demo',
        plan: prof[0]?.plan ?? 'pro',
        intakeRole: prof[0]?.intakeRole ?? 'developer',
        isDemo: true,
      },
    });
  });

  router.post('/logout', async (c) => {
    const rawToken = getCookie(c, SESSION_COOKIE_NAME);
    if (rawToken) {
      await dbCtx.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken)));
    }
    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    return c.json({ ok: true });
  });

  router.get('/me', (c) => {
    const user = c.get('user');
    return c.json({
      user,
      capabilities: {
        githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID),
      },
    });
  });

  router.get('/github', (c) => {
    if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) {
      return c.json(
        {
          error: 'github_not_configured',
          message:
            'GitHub OAuth keys are not configured in this local environment. Use Demo/Mock GitHub repository import instead.',
        },
        501,
      );
    }
    const redirectUri = encodeURIComponent(
      `${process.env.PUBLIC_API_URL ?? 'http://localhost:3001'}/api/auth/github/callback`,
    );
    const url = `https://github.com/login/oauth/authorize?client_id=${process.env.GITHUB_CLIENT_ID}&scope=read:user&redirect_uri=${redirectUri}`;
    return c.redirect(url);
  });

  return router;
}
