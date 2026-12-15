import type { NextFunction, Request, Response } from 'express'
import { sanitizePayload, SlidingWindowRateLimiter } from '../utilities/security'

const rateLimiter = new SlidingWindowRateLimiter(300, 60_000)

export function securityMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')

  const ip = req.ip || req.socket.remoteAddress || 'local'
  const check = rateLimiter.allow(ip)
  res.setHeader('X-RateLimit-Remaining', String(check.remaining))
  if (!check.allowed) {
    res.status(429).json({ error: 'Rate limit exceeded. Please retry shortly.', code: 'RATE_LIMITED' })
    return
  }

  if (req.body && typeof req.body === 'object') {
    req.body = sanitizePayload(req.body)
  }
  next()
}
