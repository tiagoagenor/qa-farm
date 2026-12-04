import { Suspense } from "react"

import { LiveCompare } from "@/components/queues/live-compare"

export default async function AoVivoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <LiveCompare id={id} />
    </Suspense>
  )
}
