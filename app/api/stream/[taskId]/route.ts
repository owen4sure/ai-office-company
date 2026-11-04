import { NextRequest, NextResponse } from 'next/server'

// This endpoint is no longer used. Streaming is handled directly in /api/run.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await params
  return NextResponse.json({ error: `Stream endpoint deprecated. taskId: ${taskId}` }, { status: 410 })
}
