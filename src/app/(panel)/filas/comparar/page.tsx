import { Suspense } from "react"

import { QueueCompare } from "@/components/queues/queue-compare"

export default function CompararPage() {
  return (
    <Suspense>
      <QueueCompare />
    </Suspense>
  )
}
