"use client";
import { useState } from "react";
export function ShareArticle({ url, title }: { url: string; title: string }) {
  const [message, setMessage] = useState("");
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setMessage("Link copiado."); }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setMessage("Copie o endereço desta página para compartilhar.");
    }
  }
  return <div className="share-bar"><span>Compartilhe este guia</span><button type="button" onClick={() => void share()} aria-label="Compartilhar este guia"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m9 10 6-4M9 14l6 4" /></svg>Compartilhar</button><small role="status">{message}</small></div>;
}
