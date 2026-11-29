import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import type { ZodType } from 'zod';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import type { Role } from '../../shared/types.ts';
import { config } from '../config.ts';
import { AppError, forbidden, unauthenticated, validationError } from '../errors.ts';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  fullName: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  requestId?: string;
}

interface JwtPayload {
  sub: string;
  role: Role;
}

export function signSessionToken(userId: string, role: Role): string {
  return jwt.sign({ sub: userId, role }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    config.isProd;

  res.cookie(config.cookieName, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps ? true : undefined,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    config.isProd;

  res.clearCookie(config.cookieName, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps ? true : undefined,
    path: '/',
  });
}

export function requestLogger(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const reqId = crypto.randomUUID().slice(0, 8);
  req.requestId = reqId;
  const start = performance.now();

  res.on('finish', () => {
    const durationMs = Math.round(performance.now() - start);
    if (req.path.startsWith('/api/')) {
      console.log(
        JSON.stringify({
          requestId: reqId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs,
        })
      );
    }
  });
  next();
}

export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  // Bearer token requests are immune to CSRF; cookie-authenticated requests require X-Requested-With: pathwise
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith !== 'pathwise') {
    next(forbidden('Missing required X-Requested-With header'));
    return;
  }
  next();
}

export const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many login attempts. Please wait a minute and try again.',
      },
    });
  },
});

async function verifySessionJwtToUser(token: string): Promise<AuthUser | null> {
  const payload = jwt.verify(token, config.jwtSecret, {
    algorithms: ['HS256'],
  }) as JwtPayload;

  const found = await db
    .select()
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);

  if (found.length === 0) return null;
  return {
    id: found[0].id,
    email: found[0].email,
    role: found[0].role,
    fullName: found[0].fullName,
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // 1. Check Authorization Bearer token (supports both Pathwise HS256 session JWT and Firebase RS256 ID token)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      const decodedHeader = jwt.decode(bearerToken, { complete: true }) as
        | { header?: { alg?: string } }
        | null;

      if (decodedHeader?.header?.alg === 'HS256') {
        const sessionUser = await verifySessionJwtToUser(bearerToken);
        if (!sessionUser) {
          next(unauthenticated('Session is no longer valid'));
          return;
        }
        req.user = sessionUser;
        next();
        return;
      }

      if (!adminAuth) {
        next(unauthenticated('Firebase authentication is not configured'));
        return;
      }

      const decoded = await adminAuth.verifyIdToken(bearerToken);
      const email = (decoded.email ?? `${decoded.uid}@firebase.local`).toLowerCase();
      const displayName =
        typeof decoded.name === 'string' && decoded.name.trim().length > 0
          ? decoded.name.trim()
          : email.split('@')[0];

      // Upsert Firebase user into PostgreSQL safely
      const existingByUid = await db
        .select()
        .from(users)
        .where(eq(users.uid, decoded.uid))
        .limit(1);

      if (existingByUid.length > 0) {
        const u = existingByUid[0];
        req.user = {
          id: u.id,
          email: u.email,
          role: u.role,
          fullName: u.fullName,
        };
        next();
        return;
      }

      const existingByEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existingByEmail.length > 0) {
        const [updated] = await db
          .update(users)
          .set({ uid: decoded.uid })
          .where(eq(users.id, existingByEmail[0].id))
          .returning();
        req.user = {
          id: updated.id,
          email: updated.email,
          role: updated.role,
          fullName: updated.fullName,
        };
        next();
        return;
      }

      const newId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const assignedRole: Role =
        config.adminEmail && email === config.adminEmail ? 'ADMIN' : 'STUDENT';

      const [inserted] = await db
        .insert(users)
        .values({
          id: newId,
          uid: decoded.uid,
          email,
          fullName: displayName,
          role: assignedRole,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, fullName: displayName },
        })
        .returning();

      req.user = {
        id: inserted.id,
        email: inserted.email,
        role: inserted.role,
        fullName: inserted.fullName,
      };
      next();
      return;
    }

    // 2. Check pw_session httpOnly JWT cookie
    const cookieToken = req.cookies?.[config.cookieName] as string | undefined;
    if (!cookieToken) {
      next(unauthenticated('Sign in required'));
      return;
    }

    const sessionUser = await verifySessionJwtToUser(cookieToken);
    if (!sessionUser) {
      next(unauthenticated('Session is no longer valid'));
      return;
    }

    req.user = sessionUser;
    next();
  } catch {
    next(unauthenticated('Invalid or expired session'));
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, (err?: unknown) => {
    if (err) {
      req.user = undefined;
    }
    next();
  });
}

export function requireRole(role: Role) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthenticated());
      return;
    }
    if (req.user.role !== role) {
      next(forbidden(`This endpoint requires ${role} access`));
      return;
    }
    next();
  };
}

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'body';
        fields[key] = issue.message;
      }
      next(validationError('Please check the submitted fields.', fields));
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
    return;
  }

  console.error('Unhandled server error:', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: 'An unexpected server error occurred. Please try again later.',
    },
  });
}
