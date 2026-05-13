import { PrismaClient } from '@prisma/client'
import { HardwareSpec, DeviceStatus } from '../types'

const prisma = new PrismaClient()

export class NodeRegistry {
  async registerDevice(
    userId: string,
    deviceHash: string,
    spec: HardwareSpec,
  ): Promise<string> {
    const existing = await prisma.device.findUnique({
      where: { deviceHash },
    })

    if (existing) {
      const updated = await prisma.device.update({
        where: { id: existing.id },
        data: {
          userId,
          platform: spec.platform,
          cpuCores: spec.cpuCores,
          ramGB: spec.ramGB,
          storageGB: spec.storageGB,
          hasGPU: spec.hasGPU,
          gpuModel: spec.gpuModel,
          networkType: spec.networkType,
          status: DeviceStatus.ONLINE,
          lastHeartbeat: new Date(),
        },
      })
      console.log(`[Registry] Device re-registered: ${updated.id}`)
      return updated.id
    }

    const device = await prisma.device.create({
      data: {
        userId,
        deviceHash,
        platform: spec.platform,
        cpuCores: spec.cpuCores,
        ramGB: spec.ramGB,
        storageGB: spec.storageGB,
        hasGPU: spec.hasGPU,
        gpuModel: spec.gpuModel,
        networkType: spec.networkType,
        status: DeviceStatus.ONLINE,
        lastHeartbeat: new Date(),
      },
    })
    console.log(`[Registry] Device registered: ${device.id}`)
    return device.id
  }

  async unregisterDevice(deviceId: string): Promise<void> {
    await prisma.device.update({
      where: { id: deviceId },
      data: { status: DeviceStatus.SUSPENDED },
    })
    console.log(`[Registry] Device suspended: ${deviceId}`)
  }

  async getDevice(deviceId: string) {
    return prisma.device.findUnique({
      where: { id: deviceId },
      include: { assignments: true },
    })
  }

  async getUserDevices(userId: string) {
    return prisma.device.findMany({
      where: { userId },
      include: { assignments: true },
    })
  }

  async updateHeartbeat(deviceId: string): Promise<void> {
    await prisma.device.update({
      where: { id: deviceId },
      data: { lastHeartbeat: new Date(), status: DeviceStatus.ONLINE },
    })
  }

  async syncDeviceSpec(deviceId: string, spec: Partial<HardwareSpec>): Promise<void> {
    const data: Record<string, unknown> = {}
    if (spec.cpuCores) data.cpuCores = spec.cpuCores
    if (spec.ramGB) data.ramGB = spec.ramGB
    if (spec.storageGB) data.storageGB = spec.storageGB
    if (spec.hasGPU !== undefined) data.hasGPU = spec.hasGPU
    if (spec.gpuModel) data.gpuModel = spec.gpuModel
    if (spec.networkType) data.networkType = spec.networkType

    await prisma.device.update({
      where: { id: deviceId },
      data,
    })
  }

  async countActiveDevices(): Promise<number> {
    return prisma.device.count({
      where: { status: DeviceStatus.ONLINE },
    })
  }
}
