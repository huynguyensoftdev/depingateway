import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'
import { requireAuth } from '../middleware/auth'

const router = Router()
const prisma = new PrismaClient()

router.use(requireAuth)

router.get('/user/:userId', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string
    const authUser = (req as any).user
    if (userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }
    const daysParam = req.query.days as string | undefined
    const days = daysParam ? parseInt(daysParam) : 30
    const since = new Date()
    since.setDate(since.getDate() - days)

    const earnings = await prisma.earning.findMany({
      where: {
        userId,
        period: { gte: since },
      },
      orderBy: { period: 'desc' },
    })

    const total = earnings.reduce((sum, e) => sum + e.usdcAmount, 0)
    const byNetwork = earnings.reduce(
      (acc, e) => {
        const key = e.network
        if (!acc[key]) acc[key] = 0
        acc[key] += e.usdcAmount
        return acc
      },
      {} as Record<string, number>,
    )

    res.json({
      earnings,
      summary: {
        totalUSD: total,
        totalTokens: earnings.reduce((sum, e) => sum + e.tokenAmount, 0),
        byNetwork,
        period: {
          from: since,
          to: new Date(),
        },
      },
    })
  } catch (err) {
    console.error('[API] Earnings error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/device/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = req.params.deviceId as string
    const earnings = await prisma.earning.findMany({
      where: { deviceId },
      orderBy: { period: 'desc' },
      take: 100,
    })
    res.json(earnings)
  } catch (err) {
    console.error('[API] Device earnings error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const [totalEarnings, totalUsers, totalDevices, lastDistribution] = await Promise.all([
      prisma.earning.aggregate({ _sum: { usdcAmount: true } }),
      prisma.user.count(),
      prisma.device.count(),
      prisma.revenueLog.findFirst({ orderBy: { createdAt: 'desc' } }),
    ])

    res.json({
      totalEarningsUSD: totalEarnings._sum.usdcAmount ?? 0,
      totalUsers,
      totalDevices,
      lastDistribution: lastDistribution?.createdAt ?? null,
    })
  } catch (err) {
    console.error('[API] Stats error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

export default router
