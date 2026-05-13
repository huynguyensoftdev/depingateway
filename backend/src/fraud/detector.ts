import { PrismaClient } from '@prisma/client'
import { DeviceStatus } from '../types'

const prisma = new PrismaClient()

interface FraudAlert {
  userId: string
  deviceId?: string
  type: FraudType
  severity: 'low' | 'medium' | 'high'
  reason: string
  timestamp: Date
}

enum FraudType {
  DUPLICATE_DEVICE = 'DUPLICATE_DEVICE',
  SPEC_MISMATCH = 'SPEC_MISMATCH',
  EARNINGS_ANOMALY = 'EARNINGS_ANOMALY',
  UPTIME_FRAUD = 'UPTIME_FRAUD',
  MULTI_ACCOUNT = 'MULTI_ACCOUNT',
}

export class FraudDetector {
  async checkDeviceRegistration(deviceHash: string, userId: string): Promise<FraudAlert | null> {
    const existing = await prisma.device.findUnique({
      where: { deviceHash },
    })

    if (existing && existing.userId !== userId) {
      return {
        userId,
        deviceId: existing.id,
        type: FraudType.DUPLICATE_DEVICE,
        severity: 'high',
        reason: `Device hash ${deviceHash} already registered by another user`,
        timestamp: new Date(),
      }
    }

    return null
  }

  async checkSpecMismatch(deviceId: string, reportedCores: number, reportedRam: number): Promise<FraudAlert | null> {
    const device = await prisma.device.findUnique({ where: { id: deviceId } })
    if (!device) return null

    const coreDiff = Math.abs(device.cpuCores - reportedCores)
    const ramDiff = Math.abs(device.ramGB - reportedRam)

    if (coreDiff > 2 || ramDiff > 2) {
      return {
        userId: device.userId,
        deviceId,
        type: FraudType.SPEC_MISMATCH,
        severity: 'medium',
        reason: `Spec mismatch: reported ${reportedCores}c/${reportedRam}GB vs registered ${device.cpuCores}c/${device.ramGB}GB`,
        timestamp: new Date(),
      }
    }

    return null
  }

  async checkEarningsAnomaly(deviceId: string): Promise<FraudAlert | null> {
    const recentEarnings = await prisma.earning.findMany({
      where: {
        deviceId,
        period: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    })

    if (recentEarnings.length === 0) return null

    const totalUSD = recentEarnings.reduce((s, e) => s + e.usdcAmount, 0)
    const device = await prisma.device.findUnique({ where: { id: deviceId } })
    if (!device) return null

    const expectedWeekly = (device.cpuCores * 0.5 + device.ramGB * 0.3)
    const ratio = totalUSD / expectedWeekly

    if (ratio > 3) {
      return {
        userId: device.userId,
        deviceId,
        type: FraudType.EARNINGS_ANOMALY,
        severity: 'high',
        reason: `Earnings anomaly: $${totalUSD.toFixed(2)} vs expected $${expectedWeekly.toFixed(2)} (${ratio.toFixed(2)}x)`,
        timestamp: new Date(),
      }
    }

    return null
  }

  async checkUptimeFraud(deviceId: string): Promise<FraudAlert | null> {
    const device = await prisma.device.findUnique({
      where: { id: deviceId },
      include: { assignments: true },
    })
    if (!device || device.assignments.length === 0) return null

    if (device.status === DeviceStatus.ONLINE && device.uptimeScore > 95) {
      const recentEarnings = await prisma.earning.findMany({
        where: {
          deviceId,
          period: { gte: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
        },
      })

      if (recentEarnings.length === 0) {
        return {
          userId: device.userId,
          deviceId,
          type: FraudType.UPTIME_FRAUD,
          severity: 'medium',
          reason: 'Device reports 95%+ uptime but has zero earnings in 3 days',
          timestamp: new Date(),
        }
      }
    }

    return null
  }

  async runAllChecks(): Promise<FraudAlert[]> {
    const alerts: FraudAlert[] = []

    const devices = await prisma.device.findMany({ where: { status: DeviceStatus.ONLINE } })

    for (const device of devices) {
      const uptimeAlert = await this.checkUptimeFraud(device.id)
      if (uptimeAlert) alerts.push(uptimeAlert)

      const earningsAlert = await this.checkEarningsAnomaly(device.id)
      if (earningsAlert) alerts.push(earningsAlert)

      const dupAlert = await this.checkDeviceRegistration(device.deviceHash, device.userId)
      if (dupAlert) alerts.push(dupAlert)
    }

    if (alerts.length > 0) {
      console.log(`[FraudDetector] Found ${alerts.length} alert(s):`)
      for (const a of alerts) {
        console.log(`  [${a.severity}] ${a.type}: ${a.reason}`)
      }
    }

    return alerts
  }
}
