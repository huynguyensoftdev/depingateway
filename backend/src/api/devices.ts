import { Router, Request, Response } from 'express'
import { PrismaClient, NetworkType as PrismaNetworkType } from '@prisma/client'
import { NodeRegistry, SmartRouter } from '../nodes'
import { FraudDetector } from '../fraud/detector'
import { requireAuth } from '../middleware/auth'
import { z } from 'zod'

const router = Router()
const prisma = new PrismaClient()

router.use(requireAuth)
const registry = new NodeRegistry()
const smartRouter = new SmartRouter()
const fraudDetector = new FraudDetector()

const registerSchema = z.object({
  userId: z.string().uuid(),
  deviceHash: z.string().min(1),
  platform: z.enum(['android', 'ios', 'web']),
  cpuCores: z.number().int().positive(),
  ramGB: z.number().positive(),
  storageGB: z.number().positive(),
  hasGPU: z.boolean().optional().default(false),
  gpuModel: z.string().optional(),
  networkType: z.enum(['wifi', '4g', '5g']).default('wifi'),
})

router.post('/register', async (req: Request, res: Response) => {
  try {
    const body = registerSchema.parse(req.body)
    const authUser = (req as any).user
    if (body.userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }

    const fraudAlert = await fraudDetector.checkDeviceRegistration(body.deviceHash, body.userId)
    if (fraudAlert) {
      res.status(409).json({
        error: 'Device already registered by another account',
        fraudAlert,
      })
      return
    }

    const deviceId = await registry.registerDevice(body.userId, body.deviceHash, {
      platform: body.platform,
      cpuCores: body.cpuCores,
      ramGB: body.ramGB,
      storageGB: body.storageGB,
      hasGPU: body.hasGPU,
      gpuModel: body.gpuModel,
      networkType: body.networkType,
    })

    const spec = {
      platform: body.platform,
      cpuCores: body.cpuCores,
      ramGB: body.ramGB,
      storageGB: body.storageGB,
      hasGPU: body.hasGPU,
      gpuModel: body.gpuModel,
      networkType: body.networkType,
    }

    const adapters = await smartRouter.selectNetworks(spec)
    const earnings = await smartRouter.estimateTotalEarnings(spec)

    // Persist NetworkAssignment records and initialize adapter nodes
    for (const adapter of adapters) {
      const nodeId = await adapter.registerNode(deviceId, spec)
      const warnMsg = await adapter.startWorker(nodeId).catch((err: Error) => err.message)
      if (warnMsg) console.warn(`[API] ${adapter.networkName}: ${warnMsg}`)
      await prisma.networkAssignment.create({
        data: {
          deviceId,
          network: adapter.networkType as unknown as PrismaNetworkType,
          nodeId,
          status: warnMsg ? 'PAUSED' : 'ACTIVE',
        },
      })
    }

    res.status(201).json({
      deviceId,
      assignedNetworks: adapters.map((n) => n.networkName),
      estimatedEarnings: earnings,
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation failed', details: err.errors })
    } else {
      console.error('[API] Device register error:', err)
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})

router.post('/:deviceId/heartbeat', async (req: Request, res: Response) => {
  try {
    const deviceId = req.params.deviceId as string
    const authUser = (req as any).user
    const device = await registry.getDevice(deviceId)
    if (!device || device.userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }
    const { cpuCores, ramGB } = req.body || {}

    await registry.updateHeartbeat(deviceId)

    if (cpuCores && ramGB) {
      const alert = await fraudDetector.checkSpecMismatch(deviceId, cpuCores, ramGB)
      if (alert) {
        console.warn(`[Fraud] ${alert.reason}`)
      }
    }

    res.json({ success: true })
  } catch (err) {
    console.error('[API] Heartbeat error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.get('/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = req.params.deviceId as string
    const authUser = (req as any).user
    const device = await registry.getDevice(deviceId)
    if (!device) {
      res.status(404).json({ error: 'Device not found' })
      return
    }
    if (device.userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }
    res.json(device)
  } catch (err) {
    console.error('[API] Device get error:', err)
    res.status(500).json({ error: 'Internal server error' })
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
    const devices = await registry.getUserDevices(userId)
    res.json(devices)
  } catch (err) {
    console.error('[API] User devices error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

router.delete('/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = req.params.deviceId as string
    const authUser = (req as any).user
    const device = await registry.getDevice(deviceId)
    if (!device || device.userId !== authUser.id) {
      res.status(403).json({ error: 'Unauthorized' })
      return
    }
    await registry.unregisterDevice(deviceId)
    res.json({ success: true })
  } catch (err) {
    console.error('[API] Device unregister error:', err)
    res.status(500).json({ error: 'Internal server error' })
  }
})

export default router
