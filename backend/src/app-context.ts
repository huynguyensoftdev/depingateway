import { RevenueDistributor } from './revenue'

let _distributor: RevenueDistributor | null = null

export function setDistributor(d: RevenueDistributor): void {
  _distributor = d
}

export function getDistributor(): RevenueDistributor {
  if (!_distributor) throw new Error('Distributor not initialized')
  return _distributor
}
