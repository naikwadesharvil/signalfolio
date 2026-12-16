import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import {
  CareerProfileDocSchema,
  SCHEMA_VERSION,
  makeProvenance,
  type CareerProfileDoc,
} from '@signalfolio/schema';
import { createDatabase, type DatabaseContext } from '../db/client.js';
import { careerProfiles, profiles, users } from '../db/schema.js';
import { hashPassword } from '../auth/crypto.js';

export interface CreateAdminOptions {
  email: string;
  password?: string;
  name?: string;
}

export async function ensureAdminAccount(
  dbCtx: DatabaseContext,
  opts: CreateAdminOptions,
): Promise<{ userId: string; email: string; created: boolean }> {
  const email = opts.email.trim().toLowerCase();
  if (!email.includes('@')) {
    throw new Error(`Invalid admin email address: "${opts.email}"`);
  }

  const existing = await dbCtx.db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    const existingUser = existing[0]!;
    if (opts.password) {
      await dbCtx.db
        .update(users)
        .set({ passwordHash: hashPassword(opts.password), deletedAt: null })
        .where(eq(users.id, existingUser.id));
    }
    const existingProfile = await dbCtx.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, existingUser.id))
      .limit(1);

    if (existingProfile.length > 0) {
      await dbCtx.db
        .update(profiles)
        .set({
          role: 'admin',
          status: 'active',
          suspensionReason: null,
          emailConfirmedAt: existingProfile[0]!.emailConfirmedAt ?? new Date(),
        })
        .where(eq(profiles.userId, existingUser.id));
    } else {
      await dbCtx.db.insert(profiles).values({
        userId: existingUser.id,
        handle: `admin-${existingUser.id.slice(0, 6)}`,
        displayName: opts.name ?? existingUser.name,
        plan: 'pro',
        role: 'admin',
        status: 'active',
        intakeRole: 'admin',
        emailConfirmedAt: new Date(),
      });
    }

    return { userId: existingUser.id, email, created: false };
  }

  const displayName = opts.name?.trim() || 'SignalFolio Admin';
  const password = opts.password ?? 'AdminPass2026!';
  const handleBase = email
    .split('@')[0]!
    .replace(/[^a-z0-9-]/gi, '-')
    .toLowerCase()
    .slice(0, 24);
  const handle = `${handleBase || 'admin'}-${Math.random().toString(36).slice(2, 6)}`;

  const [createdUser] = await dbCtx.db
    .insert(users)
    .values({
      email,
      passwordHash: hashPassword(password),
      name: displayName,
      isDemo: false,
    })
    .returning();

  if (!createdUser) {
    throw new Error('Failed to create admin user record');
  }

  await dbCtx.db.insert(profiles).values({
    userId: createdUser.id,
    handle,
    displayName,
    plan: 'pro',
    role: 'admin',
    status: 'active',
    intakeRole: 'admin',
    emailConfirmedAt: new Date(),
  });

  const adminDoc: CareerProfileDoc = CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: displayName,
      headline: 'Platform Administrator',
      summary: 'System administrator account for SignalFolio moderation and operations.',
      email,
      links: [],
      provenance: makeProvenance('typed', { ref: 'admin:create' }),
    },
    experience: [],
    education: [],
    projects: [],
    skills: [],
    awards: [],
    journal: [],
  });

  await dbCtx.db.insert(careerProfiles).values({
    userId: createdUser.id,
    doc: adminDoc,
    schemaVersion: SCHEMA_VERSION,
    reviewedAt: new Date(),
  });

  return { userId: createdUser.id, email, created: true };
}

function parseCliArgs(argv: string[]): CreateAdminOptions {
  let email = '';
  let password: string | undefined;
  let name: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--') continue;
    if (arg === '--password' && argv[i + 1]) {
      password = argv[i + 1];
      i += 1;
    } else if (arg === '--name' && argv[i + 1]) {
      name = argv[i + 1];
      i += 1;
    } else if (!arg.startsWith('--') && !email) {
      email = arg;
    }
  }

  if (!email) {
    throw new Error('Usage: pnpm admin:create <email> [--password <password>] [--name <name>]');
  }

  return { email, password, name };
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, '../../../');
  const pgliteDir = process.env.PGLITE_DIR ?? path.join(repoRoot, '.data', 'pglite');

  const dbCtx = await createDatabase(pgliteDir);
  try {
    const res = await ensureAdminAccount(dbCtx, opts);
    console.log(
      res.created
        ? `Admin user created: ${res.email} (id=${res.userId})`
        : `Existing user promoted to admin: ${res.email} (id=${res.userId})`,
    );
  } finally {
    await dbCtx.close();
  }
}

if (
  process.argv[1]?.endsWith('create-admin.ts') ||
  process.argv[1]?.endsWith('create-admin.js')
) {
  runCli().catch((err) => {
    console.error('admin:create failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
