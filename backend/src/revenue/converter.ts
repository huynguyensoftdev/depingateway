import { PrismaClient } from '@prisma/client'
import { EarningStatus } from '../types'
import { getTokenPrice } from '../services/price-oracle'
import { config } from '../config'

const prisma = new PrismaClient()

export class RevenueConverter {
  async convertPendingEarnings(): Promise<void> {
    const pending = await prisma.earning.findMany({
      where: { status: EarningStatus.PENDING },
    })

    console.log(`[Converter] Converting ${pending.length} pending earnings to USDC...`)

    let totalUserShare = 0
    let totalPlatformShare = 0
    let converted = 0
    let minPeriod = new Date()
    let maxPeriod = new Date(0)

    for (const earning of pending) {
      try {
        const rate = await getTokenPrice(earning.tokenSymbol)
        const usdcAmount = earning.tokenAmount * rate
        const userShare = usdcAmount * config.revenue.userShare
        const platformShare = usdcAmount * config.revenue.platformFee

        await prisma.earning.update({
          where: { id: earning.id },
          data: {
            usdcAmount,
            userShare,
            platformShare,
            status: EarningStatus.CONVERTED,
          },
        })
        totalUserShare += userShare
        totalPlatformShare += platformShare
        if (earning.period < minPeriod) minPeriod = earning.period
        if (earning.period > maxPeriod) maxPeriod = earning.period
        converted++
      } catch (err) {
        console.error(`[Converter] Failed for earning ${earning.id}:`, err)
        await prisma.earning.update({
          where: { id: earning.id },
          data: { status: EarningStatus.FAILED },
        })
      }
    }

    if (converted > 0) {
      await prisma.revenueLog.create({
        data: {
          totalUSD: totalUserShare + totalPlatformShare,
          userShare: totalUserShare,
          platformShare: totalPlatformShare,
          periodStart: minPeriod,
          periodEnd: maxPeriod,
          status: 'COMPLETED',
        },
      })
    }

    console.log(`[Converter] Converted ${converted}/${pending.length} earnings`)
  }

  async getConversionRate(tokenSymbol: string): Promise<number> {
    return getTokenPrice(tokenSymbol)
  }
}
