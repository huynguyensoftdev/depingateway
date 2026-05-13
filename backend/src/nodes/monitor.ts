import { PrismaClient } from '@prisma/client'
import { getAdapter } from '../adapters'
import { DeviceStatus, AssignStatus, NetworkType } from '../types'
import { config } from '../config'

const prisma = new PrismaClient()

export class NodeMonitor {
  async checkAllNodes(): Promise<void> {
    const assignments = await prisma.networkAssignment.findMany({
      where: { status: AssignStatus.ACTIVE },
      include: { device: true },
    })

    console.log(`[Monitor] Checking ${assignments.length} active nodes...`)

    for (const assignment of assignments) {
      try {
        const adapter = getAdapter(assignment.network as NetworkType)
        const status = await adapter.getStatus(assignment.nodeId)

        const offlineThreshold = config.monitor.offlineThresholdMinutes * 60 * 1000
        const offlineSince = Date.now() - status.lastHeartbeat.getTime()

        await prisma.device.update({
          where: { id: assignment.deviceId },
          data: { status: status.isOnline ? DeviceStatus.ONLINE : DeviceStatus.OFFLINE },
        })

        if (!status.isOnline && offlineSince > offlineThreshold) {
          console.log(`[Monitor] Node ${assignment.nodeId} offline for >${config.monitor.offlineThresholdMinutes}m, restarting...`)
          try {
            await adapter.startWorker(assignment.nodeId)
            console.log(`[Monitor] Restarted worker for ${assignment.nodeId}`)
          } catch (err) {
            console.error(`[Monitor] Failed to restart ${assignment.nodeId}:`, err)
          }
        }
      } catch (err) {
        console.error(`[Monitor] Error checking node ${assignment.nodeId}:`, err)
      }
    }
  }

  async getNodeHealthStats(): Promise<{
    total: number
    online: number
    offline: number
    avgUptime: number
  }> {
    const [total, online] = await Promise.all([
      prisma.device.count(),
      prisma.device.count({ where: { status: DeviceStatus.ONLINE } }),
    ])

    return {
      total,
      online,
      offline: total - online,
      avgUptime: total > 0 ? (online / total) * 100 : 0,
    }
  }
}
