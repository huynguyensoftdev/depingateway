import { PrismaClient } from '@prisma/client'
import { EarningStatus, WithdrawStatus } from '../types'
import { WalletManager } from '../blockchain'
import { config } from '../config'

const prisma = new PrismaClient()

export class RevenueDistributor {
  private walletManager: WalletManager

  constructor(walletManager: WalletManager) {
    this.walletManager = walletManager
  }

  async distributeToUsers(): Promise<void> {
    await this.walletManager.transferFromColdToHotIfNeeded()

    const grouped = await prisma.earning.groupBy({
      by: ['userId'],
      where: { status: EarningStatus.CONVERTED },
      _sum: { userShare: true },
    })

    console.log(`[Distributor] Distributing to ${grouped.length} users...`)

    let distributed = 0
    for (const group of grouped) {
      try {
        const total = group._sum.userShare ?? 0
        if (total < config.revenue.minWithdrawalUSD) {
          console.log(`[Distributor] User ${group.userId}: $${total} < min $${config.revenue.minWithdrawalUSD}, skipping`)
          continue
        }

        const user = await prisma.user.findUnique({
          where: { id: group.userId },
        })
        if (!user) continue

        const txHash = await this.walletManager.sendUSDC(user.walletAddress, total)

        await prisma.withdrawal.create({
          data: {
            userId: group.userId,
            usdcAmount: total,
            toAddress: user.walletAddress,
            txHash,
            status: WithdrawStatus.COMPLETED,
          },
        })

        await prisma.earning.updateMany({
          where: { userId: group.userId, status: EarningStatus.CONVERTED },
          data: { status: EarningStatus.DISTRIBUTED },
        })

        distributed++
        console.log(`[Distributor] Sent $${total} USDC → ${user.walletAddress} (tx: ${txHash})`)
      } catch (err) {
        console.error(`[Distributor] Failed for user ${group.userId}:`, err)
      }
    }

    console.log(`[Distributor] Distributed to ${distributed}/${grouped.length} users`)
  }

  async requestWithdraw(userId: string, amount: number, toAddress: string): Promise<string> {
    await this.walletManager.transferFromColdToHotIfNeeded()

    const pendingBalance = await this.getUserPendingBalance(userId)

    if (amount > pendingBalance) {
      throw new Error(`Insufficient balance. Available: $${pendingBalance}, requested: $${amount}`)
    }

    const txHash = await this.walletManager.sendUSDC(toAddress, amount)

    const earningRecords = await prisma.earning.findMany({
      where: { userId, status: EarningStatus.CONVERTED },
      orderBy: { createdAt: 'asc' },
    })

    let remaining = amount
    for (const record of earningRecords) {
      if (remaining <= 0) break

      const toDeduct = Math.min(record.userShare, remaining)
      remaining -= toDeduct

      const newUserShare = record.userShare - toDeduct
      if (newUserShare <= 0) {
        await prisma.earning.update({
          where: { id: record.id },
          data: { status: EarningStatus.DISTRIBUTED, userShare: 0 },
        })
      } else {
        await prisma.earning.update({
          where: { id: record.id },
          data: { userShare: newUserShare },
        })
      }
    }

    await prisma.withdrawal.create({
      data: {
        userId,
        usdcAmount: amount,
        toAddress,
        txHash,
        status: WithdrawStatus.COMPLETED,
      },
    })

    return txHash
  }

  async getUserPendingBalance(userId: string): Promise<number> {
    const result = await prisma.earning.aggregate({
      where: { userId, status: EarningStatus.CONVERTED },
      _sum: { userShare: true },
    })
    return result._sum.userShare ?? 0
  }

  async getUserTotalEarned(userId: string): Promise<number> {
    const result = await prisma.earning.aggregate({
      where: { userId, status: EarningStatus.DISTRIBUTED },
      _sum: { userShare: true },
    })
    return result._sum.userShare ?? 0
  }

  async getPlatformRevenue(): Promise<number> {
    const result = await prisma.earning.aggregate({
      where: { status: EarningStatus.DISTRIBUTED },
      _sum: { platformShare: true },
    })
    return result._sum.platformShare ?? 0
  }
}
