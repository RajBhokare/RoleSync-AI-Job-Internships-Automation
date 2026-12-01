import type { NextFunction, Request, Response } from 'express';
import { verifySupabaseOrAppToken } from '../services/authService.js';
import type { User } from '../types/domain.js';

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : queryToken;

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const user = await verifySupabaseOrAppToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired authentication token' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Authentication failed' });
  }
}
