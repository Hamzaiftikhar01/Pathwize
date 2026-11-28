import crypto from 'node:crypto';
import * as dotenv from 'dotenv';

dotenv.config();

const envSeed = [process.env.SQL_PASSWORD, process.env.SQL_DB_NAME, process.env.SQL_HOST]
  .filter(Boolean)
  .join(':');

const runtimeJwtSecret =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : envSeed
      ? crypto.createHmac('sha256', envSeed).update('pathwise-session-jwt-v1').digest('hex')
      : crypto.randomBytes(32).toString('hex');

export const config = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT ?? 3000),
  jwtSecret: runtimeJwtSecret,
  clientOrigin: process.env.CLIENT_ORIGIN ?? '',
  appUrl: process.env.APP_URL ?? '',
  adminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '',
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  disclaimer:
    'Pathwise is a planning aid. Official records and registration remain with the university.',
  cookieName: 'pw_session',
};
