import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  createDefaultPortfolioDoc,
  createEmptyCareerProfile,
  SCHEMA_VERSION,
} from '@signalfolio/schema';
import type { DatabaseContext } from '../db/client.js';
import {
  auditLog,
  authTokens,
  careerProfileRevisions,
  careerProfiles,
  portfolios,
  profiles,
  sessions,
  templates,
  users,
} from '../db/schema.js';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from './crypto.js';
import { SESSION_COOKIE_NAME, requireAuth, type AppEnv } from './middleware.js';
import { SimpleRateLimiter } from './rate-limit.js';
import { getFeatureSwitches, isDemoLoginEnabled } from '../lib/system-settings.js';
import { disconnectUserStreams } from '../realtime/routes.js';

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

const ForgotPasswordSchema = z.object({
  email: z.string().email().max(200),
});

const ResetPasswordSchema = z.object({
  token: z.string().min(10).max(200),
  newPassword: z.string().min(8).max(128),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

const ConfirmEmailStubSchema = z.object({
  token: z.string().min(10).max(200),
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
    const switches = await getFeatureSwitches(dbCtx);
    if (!switches.signupsEnabled) {
      return c.json(
        {
          error: 'signups_disabled',
          message: 'New account registrations are temporarily paused by an administrator.',
        },
        403,
      );
    }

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
      role: 'user',
      status: 'active',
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
      .where(eq(templates.key, 'cinematic'))
      .limit(1);

    if (careerProfile) {
      await dbCtx.db.insert(careerProfileRevisions).values({
        careerProfileId: careerProfile.id,
        userId: createdUser.id,
        revision: 1,
        doc: initialProfile,
        source: 'initial',
      });
      await dbCtx.db.insert(portfolios).values({
        userId: createdUser.id,
        careerProfileId: careerProfile.id,
        title: `${createdUser.name} Portfolio`,
        subdomain: handle,
        templateId: defaultTemplate[0]?.id ?? null,
        draftDoc: createDefaultPortfolioDoc(`${createdUser.name} Portfolio`, 'cinematic'),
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
          role: 'user',
          status: 'active',
          suspensionReason: null,
          emailConfirmed: false,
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

    const profRows = await dbCtx.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);
    const prof = profRows[0];

    if (prof?.status === 'suspended') {
      return c.json(
        {
          error: 'account_suspended',
          message: prof.suspensionReason || 'Your account has been suspended by an administrator.',
        },
        403,
      );
    }

    await issueSession(c, user.id);

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        handle: prof?.handle ?? 'user',
        plan: prof?.plan ?? 'free',
        role: (prof?.role as 'user' | 'admin') ?? 'user',
        status: (prof?.status as 'active' | 'suspended') ?? 'active',
        suspensionReason: prof?.suspensionReason ?? null,
        emailConfirmed: Boolean(prof?.emailConfirmedAt),
        intakeRole: prof?.intakeRole ?? 'developer',
        isDemo: user.isDemo,
      },
    });
  });

  router.post('/demo', async (c) => {
    if (!isDemoLoginEnabled()) {
      return c.json(
        {
          error: 'demo_disabled',
          message: 'One-click demo sign-in is disabled outside local development.',
        },
        403,
      );
    }

    const ip = c.req.header('x-forwarded-for') ?? 'local';
    if (!limiter.check(`demo:${ip}`)) {
      return c.json({ error: 'rate_limited', message: 'Too many demo login attempts.' }, 429);
    }

    const demoUsers = await dbCtx.db
      .select()
      .from(users)
      .where(eq(users.email, 'demo@signalfolio.local'))
      .limit(1);
    const demoUser = demoUsers[0];
    if (!demoUser || demoUser.deletedAt) {
      return c.json(
        { error: 'demo_unavailable', message: 'Demo account has not been seeded yet.' },
        404,
      );
    }
    const profRows = await dbCtx.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, demoUser.id))
      .limit(1);
    const prof = profRows[0];
    if (prof?.status === 'suspended') {
      return c.json(
        {
          error: 'account_suspended',
          message: prof.suspensionReason || 'The demo account is currently suspended.',
        },
        403,
      );
    }

    await issueSession(c, demoUser.id);

    return c.json({
      user: {
        id: demoUser.id,
        email: demoUser.email,
        name: demoUser.name,
        handle: prof?.handle ?? 'demo',
        plan: prof?.plan ?? 'pro',
        role: (prof?.role as 'user' | 'admin') ?? 'user',
        status: (prof?.status as 'active' | 'suspended') ?? 'active',
        suspensionReason: prof?.suspensionReason ?? null,
        emailConfirmed: Boolean(prof?.emailConfirmedAt),
        intakeRole: prof?.intakeRole ?? 'developer',
        isDemo: true,
      },
    });
  });

  router.post('/forgot-password', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = ForgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (!limiter.check(`forgot:${email}`)) {
      return c.json({ error: 'rate_limited', message: 'Too many reset requests. Try again soon.' }, 429);
    }

    const found = await dbCtx.db.select().from(users).where(eq(users.email, email)).limit(1);
    const targetUser = found[0];
    let devResetUrl: string | undefined;

    if (targetUser && !targetUser.deletedAt) {
      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await dbCtx.db.insert(authTokens).values({
        userId: targetUser.id,
        kind: 'password_reset',
        tokenHash,
        expiresAt,
      });

      const appBase = process.env.PUBLIC_APP_URL ?? 'http://localhost:5173';
      const resetUrl = `${appBase}/?reset_token=${rawToken}`;
      console.log(`[SignalFolio local auth stub] Password reset link for ${email}: ${resetUrl}`);
      if (process.env.NODE_ENV !== 'production') {
        devResetUrl = resetUrl;
      }
    }

    return c.json({
      ok: true,
      message: 'If an account matches that email, a local reset link has been logged to the dev console.',
      ...(devResetUrl ? { devResetUrl } : {}),
    });
  });

  router.post('/reset-password', async (c) => {
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    if (!limiter.check(`reset:${ip}`)) {
      return c.json({ error: 'rate_limited', message: 'Too many reset attempts.' }, 429);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const now = new Date();
    const tokenHash = hashToken(parsed.data.token.trim());
    const rows = await dbCtx.db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.kind, 'password_reset'),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, now),
        ),
      )
      .limit(1);
    const tokenRow = rows[0];
    if (!tokenRow) {
      return c.json(
        { error: 'invalid_token', message: 'Reset token is invalid or has expired.' },
        400,
      );
    }

    await dbCtx.db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword) })
      .where(eq(users.id, tokenRow.userId));
    await dbCtx.db
      .update(authTokens)
      .set({ usedAt: now })
      .where(eq(authTokens.id, tokenRow.id));
    await dbCtx.db.delete(sessions).where(eq(sessions.userId, tokenRow.userId));

    await dbCtx.db.insert(auditLog).values({
      userId: tokenRow.userId,
      action: 'auth.password_reset',
      target: tokenRow.userId,
      meta: { stub: true },
    });

    return c.json({ ok: true });
  });

  router.post('/change-password', async (c) => {
    const user = requireAuth(c);
    if (user.isDemo) {
      return c.json(
        { error: 'demo_protected', message: 'The shared Demo account password cannot be changed.' },
        400,
      );
    }

    const body = await c.req.json().catch(() => null);
    const parsed = ChangePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const dbUsers = await dbCtx.db.select().from(users).where(eq(users.id, user.id)).limit(1);
    const dbUser = dbUsers[0];
    if (!dbUser || !verifyPassword(parsed.data.currentPassword, dbUser.passwordHash)) {
      return c.json({ error: 'invalid_credentials', message: 'Current password is incorrect.' }, 401);
    }

    await dbCtx.db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword) })
      .where(eq(users.id, user.id));

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'auth.password_change',
      target: user.id,
      meta: {},
    });

    return c.json({ ok: true });
  });

  router.post('/request-email-confirm-stub', async (c) => {
    const user = requireAuth(c);
    const rawToken = generateOpaqueToken(24);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await dbCtx.db.insert(authTokens).values({
      userId: user.id,
      kind: 'email_confirm',
      tokenHash,
      expiresAt,
    });

    const appBase = process.env.PUBLIC_APP_URL ?? 'http://localhost:5173';
    const confirmUrl = `${appBase}/?confirm_email_token=${rawToken}`;
    console.log(`[SignalFolio local auth stub] Email confirmation stub link for ${user.email}: ${confirmUrl}`);

    return c.json({
      ok: true,
      message: 'Local email confirmation stub link generated and printed to the dev console.',
      ...(process.env.NODE_ENV !== 'production' ? { devConfirmUrl: confirmUrl } : {}),
    });
  });

  router.post('/confirm-email-stub', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = ConfirmEmailStubSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const now = new Date();
    const tokenHash = hashToken(parsed.data.token.trim());
    const rows = await dbCtx.db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.kind, 'email_confirm'),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, now),
        ),
      )
      .limit(1);
    const tokenRow = rows[0];
    if (!tokenRow) {
      return c.json(
        { error: 'invalid_token', message: 'Confirmation stub token is invalid or expired.' },
        400,
      );
    }

    await dbCtx.db
      .update(profiles)
      .set({ emailConfirmedAt: now })
      .where(eq(profiles.userId, tokenRow.userId));
    await dbCtx.db
      .update(authTokens)
      .set({ usedAt: now })
      .where(eq(authTokens.id, tokenRow.id));

    await dbCtx.db.insert(auditLog).values({
      userId: tokenRow.userId,
      action: 'auth.email_confirm_stub',
      target: tokenRow.userId,
      meta: { stub: true },
    });

    return c.json({ ok: true, confirmedAt: now.toISOString() });
  });

  router.post('/logout', async (c) => {
    const currentUser = c.get('user');
    const rawToken = getCookie(c, SESSION_COOKIE_NAME);
    if (rawToken) {
      await dbCtx.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken)));
    }
    if (currentUser?.id) {
      disconnectUserStreams(currentUser.id);
    }
    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    return c.json({ ok: true });
  });

  router.get('/me', async (c) => {
    const user = c.get('user');
    const switches = await getFeatureSwitches(dbCtx);
    return c.json({
      user,
      capabilities: {
        githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID),
        demoLoginEnabled: isDemoLoginEnabled(),
        featureSwitches: switches,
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
