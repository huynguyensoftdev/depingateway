import { Request, Response, NextFunction } from 'express'
import { PrismaClient } from '@prisma/client'
import crypto from 'crypto'

const prisma = new PrismaClient()

export async function createAdminToken(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

  await prisma.adminToken.create({
    data: { userId, token, expiresAt },
  })

  return token
}

async function verifyAdminToken(token: string): Promise<string | null> {
  const entry = await prisma.adminToken.findUnique({ where: { token } })
  if (!entry || entry.expiresAt < new Date()) {
    if (entry) {
      await prisma.adminToken.delete({ where: { id: entry.id } })
    }
    return null
  }
  return entry.userId
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization header' })
    return
  }

  const token = authHeader.slice(7)
  const userId = await verifyAdminToken(token)
  if (!userId) {
    res.status(401).json({ error: 'Invalid or expired token' })
    return
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, email: true, displayName: true },
  })

  if (!user || user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin access required' })
    return
  }

  ;(req as any).admin = user
  next()
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization header' })
    return
  }

  const token = authHeader.slice(7)
  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: { select: { id: true, role: true } } },
  })

  if (!session || session.expiresAt < new Date()) {
    if (session) {
      await prisma.session.delete({ where: { id: session.id } })
    }
    res.status(401).json({ error: 'Invalid or expired token' })
    return
  }

  ;(req as any).user = session.user
  next()
}
