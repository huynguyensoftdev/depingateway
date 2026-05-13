import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'
import { WithdrawStatus } from '../types'
import { requireAuth } from '../middleware/auth'
import { getDistributor } from '../app-context'
import { z } from 'zod'

const router = Router()
const prisma = new PrismaClient()

router.use(requireAuth)

const withdrawSchema = z.object({
  userId: z.string().uuid(),
  amount: z.number().positive(),
  toAddress: z.string().optional().default(''),
})

router.post('/', async (req: Request, res: Response) => {
  try {
    const body = withdrawSchema.parse(req.body)
    const authUser = (req as any).user
    if (body.userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }

    if (body.amount < 10) {
      res.status(400).json({ error: `Minimum withdrawal is $10.00` })
      return
    }

    const pending = await prisma.withdrawal.findFirst({
      where: { userId: body.userId, status: WithdrawStatus.PENDING },
    })
    if (pending) {
      res.status(400).json({ error: 'Already have a pending withdrawal' })
      return
    }

    // If no toAddress, use user's custodial wallet
    let toAddress = body.toAddress
    if (!toAddress) {
      const user = await prisma.user.findUnique({ where: { id: body.userId } })
      if (!user) {
        res.status(404).json({ error: 'User not found' })
        return
      }
      toAddress = user.walletAddress
    }

    // Process withdrawal immediately through the distributor
    const distributor = getDistributor()
    const txHash = await distributor.requestWithdraw(body.userId, body.amount, toAddress)

    res.status(201).json({
      userId: body.userId,
      usdcAmount: body.amount,
      toAddress,
      txHash,
      status: WithdrawStatus.COMPLETED,
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      const message = err instanceof Error ? err.message : 'Internal server error'
      console.error('[API] Withdraw error:', message)
      res.status(400).json({ error: message })
    }
  }
})

router.get('/user/:userId', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string
    const authUser = (req as any).user
    if (userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }
    const withdrawals = await prisma.withdrawal.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    })
    res.json(withdrawals)
  } catch (err) {
    console.error('[API] Withdraw history error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

export default router
