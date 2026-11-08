"use client";
import { useEffect, useState } from "react";
import Link from "@/ui/link";
import { useAuth } from "./auth-provider";
import { UiIcon } from "./icons";
export function AdminLink() {
  const { user } = useAuth();
  const [allowedUid, setAllowedUid] = useState<string | null>(null);
  useEffect(() => {
    if (!user) return;
    let active = true;
    void fetch("/api/admin/session", { credentials: "same-origin", cache: "no-store" }).then(response => { if (!response.ok) throw new Error("Acesso não autorizado"); if (active) setAllowedUid(user.uid); }).catch(() => { if (active) setAllowedUid(null); });
    return () => { active = false; };
  }, [user]);
  return user && allowedUid === user.uid ? <Link href="/admin" className="button secondary"><UiIcon name="shield" />Administração</Link> : null;
}
