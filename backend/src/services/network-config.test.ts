import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@prisma/client', () => ({
  PrismaClient: vi.fn(() => ({
    networkConfig: {
      findMany: vi.fn().mockRejectedValue(new Error('DB not ready')),
    },
  })),
}))

const OLD_ENV = process.env

beforeEach(() => {
  vi.resetModules()
  process.env = { ...OLD_ENV }
})

describe('NetworkConfigService', () => {
  it('falls back to GRASS_API_TOKEN env when DB is empty', async () => {
    process.env.GRASS_API_TOKEN = 'test-grass-token'
    const { networkConfigService } = await import('./network-config')
    const config = await networkConfigService.getConfig('GRASS')
    expect(config.apiKey).toBe('test-grass-token')
    expect(config.endpoint).toBe('')
  })

  it('returns empty apiKey for unknown networks', async () => {
    const { networkConfigService } = await import('./network-config')
    const config = await networkConfigService.getConfig('UNKNOWN')
    expect(config.apiKey).toBe('')
    expect(config.isActive).toBe(true)
  })

  it('returns empty apiKey when env not set', async () => {
    delete process.env.GRASS_API_TOKEN
    const { networkConfigService } = await import('./network-config')
    const config = await networkConfigService.getConfig('GRASS')
    expect(config.apiKey).toBe('')
  })
})
