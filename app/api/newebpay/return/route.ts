import { NextRequest, NextResponse } from "next/server";
export async function POST(request: NextRequest) {
  // Navigation only: never confirms payment using untrusted return parameters.
  const order=request.nextUrl.searchParams.get('order')||'';
  const target=order?`/pay?order=${encodeURIComponent(order)}&gateway=returned`:'/?payment=returned';
  return NextResponse.redirect(new URL(target,request.url),303);
}
