import cron from 'node-cron'
import { PrismaClient } from '@prisma/client'
import { NodeMonitor } from './nodes/monitor'
import { RevenueCollector, RevenueConverter, RevenueDistributor } from './revenue'
import { WalletManager } from './blockchain'
import { FraudDetector } from './fraud/detector'
import { config } from './config'

const prisma = new PrismaClient()

export class Scheduler {
  private monitor: NodeMonitor
  private collector: RevenueCollector
  private converter: RevenueConverter
  private distributor: RevenueDistributor
  private walletManager: WalletManager
  private fraudDetector: FraudDetector
  private tasks: Array<{ name: string; task: cron.ScheduledTask }> = []

  constructor(walletManager: WalletManager, distributor?: RevenueDistributor) {
    this.walletManager = walletManager
    this.monitor = new NodeMonitor()
    this.collector = new RevenueCollector()
    this.converter = new RevenueConverter()
    this.distributor = distributor ?? new RevenueDistributor(walletManager)
    this.fraudDetector = new FraudDetector()
  }

  start(): void {
    this.tasks.push({
      name: 'health-check',
      task: cron.schedule(`*/${config.monitor.healthCheckIntervalMinutes} * * * *`, async () => {
        console.log('[Scheduler] Running health check...')
        try {
          await this.monitor.checkAllNodes()
          const stats = await this.monitor.getNodeHealthStats()
          console.log(`[Scheduler] Devices: ${stats.online}/${stats.total} online, ${stats.offline} offline`)
        } catch (err) {
          console.error('[Scheduler] Health check error:', err)
        }
      }),
    })

    this.tasks.push({
      name: 'revenue-collect',
      task: cron.schedule(`0 */${config.collector.collectIntervalHours} * * *`, async () => {
        console.log('[Scheduler] Running revenue collection...')
        try {
          await this.collector.collectAll()
          await this.converter.convertPendingEarnings()
        } catch (err) {
          console.error('[Scheduler] Collection error:', err)
        }
      }),
    })

    this.tasks.push({
      name: 'payout',
      task: cron.schedule(config.revenue.payoutSchedule, async () => {
        console.log('[Scheduler] Running payout distribution...')
        try {
          const hotSol = await this.walletManager.getSolBalance(this.walletManager.getHotWallet().publicKey)
          const hotUsdc = await this.walletManager.getUsdcBalance(this.walletManager.getHotWallet().publicKey)
          console.log(`[Scheduler] Hot wallet: ${hotSol} SOL, ${hotUsdc} USDC`)

          if (hotSol < 0.002) {
            await this.walletManager.transferFromColdToHotIfNeeded()
          }
          if (hotUsdc > 0) {
            await this.distributor.distributeToUsers()
          } else {
            console.log('[Scheduler] No USDC in hot wallet to distribute')
          }
        } catch (err) {
          console.error('[Scheduler] Payout error:', err)
        }
      }),
    })

    this.tasks.push({
      name: 'pending-withdrawals',
      task: cron.schedule('*/30 * * * *', async () => {
        console.log('[Scheduler] Processing pending withdrawals...')
        try {
          const hotSol = await this.walletManager.getSolBalance(this.walletManager.getHotWallet().publicKey)
          const hotUsdc = await this.walletManager.getUsdcBalance(this.walletManager.getHotWallet().publicKey)
          console.log(`[Scheduler] Hot wallet: ${hotSol} SOL, ${hotUsdc} USDC`)

          const pending = await prisma.withdrawal.findMany({
            where: { status: 'PENDING' },
          })
          for (const w of pending) {
            try {
              if (hotSol < 0.001) {
                await this.walletManager.transferFromColdToHotIfNeeded()
              }
              const txHash = await this.walletManager.sendUSDC(w.toAddress, w.usdcAmount)
              await prisma.withdrawal.update({
                where: { id: w.id },
                data: { status: 'COMPLETED', txHash },
              })
              console.log(`[Scheduler] ✅ Withdrawal ${w.id}: $${w.usdcAmount} → ${w.toAddress} (tx: ${txHash})`)
            } catch (err) {
              console.error(`[Scheduler] ❌ Withdrawal ${w.id} failed:`, err)
              await prisma.withdrawal.update({
                where: { id: w.id },
                data: { status: 'FAILED' },
              })
            }
          }
        } catch (err) {
          console.error('[Scheduler] Pending withdrawal processing error:', err)
        }
      }),
    })

    this.tasks.push({
      name: 'hot-wallet-refill',
      task: cron.schedule(`0 */${config.hotWallet.refillIntervalHours} * * *`, async () => {
        console.log('[Scheduler] Checking wallet balances...')
        try {
          const coldUsdc = await this.walletManager.getUsdcBalance(this.walletManager.getColdWallet().publicKey)
          const coldSol = await this.walletManager.getSolBalance(this.walletManager.getColdWallet().publicKey)
          const hotUsdc = await this.walletManager.getUsdcBalance(this.walletManager.getHotWallet().publicKey)
          const hotSol = await this.walletManager.getSolBalance(this.walletManager.getHotWallet().publicKey)
          console.log(`[Scheduler] Cold: ${coldSol} SOL, ${coldUsdc} USDC | Hot: ${hotSol} SOL, ${hotUsdc} USDC`)
          await this.walletManager.transferFromColdToHotIfNeeded()
        } catch (err) {
          console.error('[Scheduler] Wallet refill error:', err)
        }
      }),
    })

    this.tasks.push({
      name: 'fraud-detection',
      task: cron.schedule(`0 */${config.fraud.checkIntervalHours} * * *`, async () => {
        console.log('[Scheduler] Running fraud detection...')
        try {
          await this.fraudDetector.runAllChecks()
        } catch (err) {
          console.error('[Scheduler] Fraud detection error:', err)
        }
      }),
    })

    console.log('[Scheduler] Started')
    for (const t of this.tasks) {
      console.log(`  - ${t.name}: running`)
    }
  }

  stop(): void {
    console.log('[Scheduler] Stopping all tasks...')
    for (const t of this.tasks) {
      t.task.stop()
      console.log(`  - ${t.name}: stopped`)
    }
    this.tasks = []
  }
}
