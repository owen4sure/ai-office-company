import { NextResponse } from 'next/server'

// This endpoint is no longer used. Task orchestration is handled in /api/run.
export async function POST() {
  return NextResponse.json({ error: 'Task endpoint deprecated. Use /api/run instead.' }, { status: 410 })
}
