import { Suspense } from "react"

import { QueueReport } from "@/components/queues/queue-report"

export default async function RelatorioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <QueueReport id={id} />
    </Suspense>
  )
}
