import { NextResponse } from "next/server";
import { publicSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = publicSupabase();
    const [
      { data: methods, error: methodError },
      { data: items, error: itemError },
      { data: subItems, error: subError },
      { data: textAvailable, error: textCapacityError },
    ] = await Promise.all([
      db
        .from("consultation_methods")
        .select(
          "id,code,title,description,duration_minutes,base_price,monthly_limit,reply_days,sort_order",
        )
        .eq("is_active", true)
        .order("sort_order"),
      db
        .from("booking_items")
        .select(
          "id,code,title,description,price,allow_quantity,option_mode,sort_order",
        )
        .eq("is_active", true)
        .order("sort_order"),
      db
        .from("sub_items")
        .select("id,item_id,title,description,price,is_default,sort_order")
        .eq("is_active", true)
        .order("sort_order"),
      db.rpc("text_booking_available"),
    ]);
    if (methodError || itemError || subError)
      throw methodError || itemError || subError;
    const merged = (items ?? []).map((item) => ({
      ...item,
      sub_items: (subItems ?? []).filter((sub) => sub.item_id === item.id),
    }));
    return NextResponse.json({
      methods,
      items: merged,
      textFull: textCapacityError ? true : textAvailable === false,
      textCapacityError: textCapacityError ? "文字名額暫時無法確認，請重新整理名額。" : "",
    },{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "無法讀取預約資料" },
      { status: 500 },
    );
  }
}
