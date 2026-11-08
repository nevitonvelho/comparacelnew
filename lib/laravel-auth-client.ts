export async function endLaravelSession() {
  const response = await fetch("/api/auth/session", { method: "DELETE", cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível encerrar a sessão no backend. Tente novamente.");
}
