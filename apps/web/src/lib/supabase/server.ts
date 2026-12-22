import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import type { Database } from "@/types/database.types";

export async function createClient() {
  const cookieStore = await cookies();
  let incomingUserAgent: string | null = null;
  try {
    const headerStore = await headers();
    incomingUserAgent = headerStore.get("user-agent");
  } catch {
    // Fuera de contexto de request HTTP
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "[Vittkly] Variables de entorno NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY no configuradas.",
    );
  }

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    ...(incomingUserAgent
      ? {
          global: {
            headers: {
              "user-agent": incomingUserAgent,
            },
          },
        }
      : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // In Server Components, cookie setting can be ignored if middleware handles refreshing
        }
      },
    },
  });
}
