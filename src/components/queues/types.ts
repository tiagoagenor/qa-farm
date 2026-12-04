import type { ItemStatus, Queue, QueueStatus } from "@/core/types"

export interface QueueSummaryDto {
  id: string
  name: string
  createdAt: string
  finishedAt: string | null
  appId: string
  env: string
  project?: "robot" | "giat"
  status: QueueStatus
  options: { timeoutSec: number; retries: number }
  total: number
  counts: Record<ItemStatus, number>
  finished: number
  progress: number
  avgDurationSec: number | null
  minDurationSec: number | null
  maxDurationSec: number | null
  startedAt?: string
  lastEndedAt?: string
  minTheoreticalSec: number
  devicesUsed: number
  peakParallel: number
}

export interface QueueDetailDto {
  summary: QueueSummaryDto
  queue: Queue
  serverNow?: string
}
