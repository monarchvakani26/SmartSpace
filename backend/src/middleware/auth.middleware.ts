import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { jwtSecret } from '../config';

const prisma = new PrismaClient();
let demoUser: AuthRequest['user'] | undefined;

export interface AuthRequest extends Request {
  user?: { id: string; email: string; role: string; name: string };
}

export const authMiddleware = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  // TEMPORARY demo switch: AUTH_DISABLED=true skips login and acts as the seeded admin. Remove before real use.
  if (process.env.AUTH_DISABLED === 'true') {
    try {
      demoUser ??= await prisma.user
        .findUnique({ where: { email: 'admin@aiinteriorplanner.com' } })
        .then((u) => (u ? { id: u.id, email: u.email, role: u.role, name: u.name } : undefined));
      if (demoUser) {
        req.user = demoUser;
        next();
        return;
      }
    } catch {
      /* fall through to normal auth */
    }
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized — missing token' });
    return;
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, jwtSecret()) as any;
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized — invalid token' });
  }
};
