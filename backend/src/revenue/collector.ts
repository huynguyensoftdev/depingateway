import { PrismaClient, NetworkType as PrismaNetworkType } from '@prisma/client'
import { getAdapter, getAllAdapters } from '../adapters'
import { EarningStatus } from '../types'

const prisma = new PrismaClient()

export class RevenueCollector {
  async collectAll(): Promise<void> {
    // Reset per-cycle tracking on adapters that share a system wallet (e.g. Acurast)
    for (const adapter of getAllAdapters()) {
      if ('resetCollectionCycle' in adapter) {
        ;(adapter as any).resetCollectionCycle()
      }
    }

    const assignments = await prisma.networkAssignment.findMany({
      where: { status: 'ACTIVE' },
      include: { device: true },
    })

    console.log(`[Collector] Collecting earnings from ${assignments.length} assignments...`)

    let collected = 0
    for (const assignment of assignments) {
      try {
        await this.collectForNode(assignment)
        collected++
      } catch (err) {
        console.error(`[Collector] Failed for ${assignment.nodeId}:`, err)
      }
    }

    console.log(`[Collector] Collected earnings from ${collected}/${assignments.length} nodes`)
  }

  private async collectForNode(assignment: {
    id: string
    deviceId: string
    network: PrismaNetworkType
    nodeId: string
    device: { userId: string; lastHeartbeat: Date | null }
  }): Promise<void> {
    const networkStr = assignment.network as unknown as string
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000)

    let tokenAmount = 0
    let tokenSymbol = networkStr

    try {
      const adapter = getAdapter(networkStr as never)
      const earnings = await adapter.getEarnings(assignment.nodeId, since)
      tokenAmount = earnings.tokenAmount
      tokenSymbol = earnings.tokenSymbol
    } catch (err) {
      console.warn(`[Collector] ${networkStr} adapter error: ${(err as Error).message}`)
    }

    if (tokenAmount <= 0) return

    // Look up network wallet for receiving address
    let receivingWallet = ''
    try {
      const nw = await prisma.networkWallet.findUnique({ where: { network: networkStr } })
      if (nw?.receivingAddress) receivingWallet = nw.receivingAddress
    } catch {}

    await prisma.earning.create({
      data: {
        deviceId: assignment.deviceId,
        userId: assignment.device.userId,
        network: assignment.network,
        tokenSymbol,
        tokenAmount,
        period: since,
        status: EarningStatus.PENDING,
        receivingWallet: receivingWallet || undefined,
      },
    })

    console.log(`[Collector] Recorded ${tokenAmount} ${tokenSymbol} from ${assignment.nodeId}${receivingWallet ? ` → ${receivingWallet}` : ''}`)
  }
}
