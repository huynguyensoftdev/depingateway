import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'
import { ethers } from 'ethers'
import { WalletManager } from '../blockchain'
import { createAdminToken } from '../middleware/auth'
import { config } from '../config'
import { z } from 'zod'

const router = Router()
const prisma = new PrismaClient()

async function createSession(userId: string): Promise<string> {
  const token = ethers.hexlify(ethers.randomBytes(32))
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days
  await prisma.session.create({ data: { userId, token, expiresAt } })
  return token
}

const nonces = new Map<string, { nonce: string; expiresAt: Date }>()

router.get('/nonce/:wallet', async (req: Request, res: Response) => {
  try {
    const wallet = req.params.wallet as string
    if (!ethers.isAddress(wallet)) {
      res.status(400).json({ error: 'Invalid wallet address' })
      return
    }

    const nonce = ethers.hexlify(ethers.randomBytes(32))
    nonces.set(wallet.toLowerCase(), {
      nonce,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    })

    res.json({
      nonce,
      message: `DePIN Gateway Authentication\n\nSign this message to verify you own this wallet.\n\nWallet: ${wallet}\nNonce: ${nonce}\n\nThis request will not trigger a blockchain transaction or cost any gas fees.`,
    })
  } catch (err) {
    console.error('[Auth] Nonce error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

const verifySchema = z.object({
  wallet: z.string(),
  signature: z.string(),
})

router.post('/verify', async (req: Request, res: Response) => {
  try {
    const body = verifySchema.parse(req.body)
    if (!ethers.isAddress(body.wallet)) {
      res.status(400).json({ error: 'Invalid wallet address' })
      return
    }

    const walletLower = body.wallet.toLowerCase()
    const stored = nonces.get(walletLower)
    if (!stored) {
      res.status(400).json({ error: 'No nonce requested. Call /nonce first.' })
      return
    }
    if (stored.expiresAt < new Date()) {
      nonces.delete(walletLower)
      res.status(400).json({ error: 'Nonce expired. Request a new one.' })
      return
    }

    const message = `DePIN Gateway Authentication\n\nSign this message to verify you own this wallet.\n\nWallet: ${body.wallet}\nNonce: ${stored.nonce}\n\nThis request will not trigger a blockchain transaction or cost any gas fees.`

    const recovered = ethers.verifyMessage(message, body.signature)
    if (recovered.toLowerCase() !== walletLower) {
      res.status(401).json({ error: 'Signature does not match wallet address' })
      return
    }

    nonces.delete(walletLower)

    let user = await prisma.user.findUnique({
      where: { walletAddress: body.wallet },
    })

    if (!user) {
      user = await prisma.user.create({
        data: {
          walletAddress: body.wallet,
          email: null,
        },
      })
    }

    const token = await createSession(user.id)

    res.json({
      token,
      user: {
        id: user.id,
        walletAddress: user.walletAddress,
        email: user.email,
      },
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Auth] Verify error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

router.get('/me/:wallet', async (req: Request, res: Response) => {
  try {
    const wallet = req.params.wallet as string
    const user = await prisma.user.findUnique({
      where: { walletAddress: wallet },
      include: {
        devices: true,
        withdrawals: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    })
    if (!user) {
      res.status(404).json({ error: 'User not found' })
      return
    }

    const totalEarnings = await prisma.earning.aggregate({
      where: { userId: user.id, status: 'DISTRIBUTED' },
      _sum: { userShare: true },
    })
    const pendingEarnings = await prisma.earning.aggregate({
      where: { userId: user.id, status: 'CONVERTED' },
      _sum: { userShare: true },
    })

    res.json({
      ...user,
      balance: {
        available: pendingEarnings._sum.userShare ?? 0,
        totalEarned: totalEarnings._sum.userShare ?? 0,
      },
    })
  } catch (err) {
    console.error('[Auth] Me error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

const emailSchema = z.object({
  email: z.string().email(),
})

router.post('/email', async (req: Request, res: Response) => {
  try {
    const body = emailSchema.parse(req.body)

    let user = await prisma.user.findUnique({
      where: { email: body.email },
    })

    if (!user) {
      const walletManager = new WalletManager()
      const custodialWallet = walletManager.generateUserWallet()

      user = await prisma.user.create({
        data: {
          walletAddress: custodialWallet.publicKey,
          email: body.email,
        },
      })
    }

    const token = await createSession(user.id)

    res.json({
      token,
      user: {
        id: user.id,
        walletAddress: user.walletAddress,
        email: user.email,
      },
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Auth] Email login error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

const googleSchema = z.object({
  email: z.string().email(),
  googleId: z.string().min(1),
})

router.post('/google', async (req: Request, res: Response) => {
  try {
    const body = googleSchema.parse(req.body)

    let user = await prisma.user.findFirst({
      where: { googleId: body.googleId },
    })

    if (!user) {
      const walletManager = new WalletManager()
      const custodialWallet = walletManager.generateUserWallet()

      user = await prisma.user.create({
        data: {
          walletAddress: custodialWallet.publicKey,
          googleId: body.googleId,
          email: body.email,
          role: 'USER',
        },
      })
    }

    const token = await createSession(user.id)

    res.json({
      token,
      user: {
        id: user.id,
        walletAddress: user.walletAddress,
        email: user.email,
      },
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Auth] Google login error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

router.post('/admin/login', async (req: Request, res: Response) => {
  try {
    const body = googleSchema.parse(req.body)

    const adminList: string[] = config.adminEmails

    if (!adminList.includes(body.email)) {
      res.status(403).json({ error: 'Email không có quyền admin' })
      return
    }

    let user = await prisma.user.findFirst({
      where: { OR: [{ googleId: body.googleId }, { email: body.email }] },
    })

    if (!user) {
      const walletManager = new WalletManager()
      const custodialWallet = walletManager.generateUserWallet()

      user = await prisma.user.create({
        data: {
          walletAddress: custodialWallet.publicKey,
          googleId: body.googleId,
          email: body.email,
          role: 'ADMIN',
        },
      })
    } else {
      const updates: Record<string, string> = {}
      if (!user.googleId) updates.googleId = body.googleId
      if (user.role !== 'ADMIN') updates.role = 'ADMIN'
      if (Object.keys(updates).length > 0) {
        await prisma.user.update({
          where: { id: user.id },
          data: updates,
        })
      }
    }

    const adminToken = await createAdminToken(user.id)

    res.json({
      token: adminToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: 'ADMIN',
      },
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[Auth] Admin login error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

export default router
