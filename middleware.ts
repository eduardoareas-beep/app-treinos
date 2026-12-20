import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isMaintenanceOn, maintenanceResponse } from "@/lib/maintenance";

export async function middleware(request: NextRequest) {
  if (isMaintenanceOn(process.env.MAINTENANCE_MODE)) {
    const blocked = maintenanceResponse(request.nextUrl.pathname, request.method);
    if (blocked) return blocked;
  }
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
