import { NextRequest } from "next/server";
import { proxyCoreJsonRequest } from "@/lib/apiProxy";

export async function POST(req: NextRequest) {
  return proxyCoreJsonRequest(req, "/hospital-survival", {
    method: "POST",
    body: await req.text(),
  });
}
