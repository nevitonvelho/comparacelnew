import { useEffect, useState } from 'react';
import Button from 'antd/es/button';
import Ui from './Ui';
import { integer } from './format';
import { login, session } from './store';
import { useStore } from './mini-store';
import { pageIdentity, popularity, type PageKind } from '../../../lib/engagement-model';
import { emptyReactions, reactionOptions, reactionSummary, type Reaction } from '../../../lib/reaction-model';

const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export default function Engagement({ kind, ids }: { kind: PageKind; ids: string[] }) {
  const user = useStore(session).user, identity = pageIdentity(kind, ids);
  const [counts, setCounts] = useState<{ views: number; likes: number } | null>(null), [reactions, setReactions] = useState({ ...emptyReactions }), [vote, setVote] = useState<Reaction | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  async function stats() {
    if (kind !== 'product' || !identity) return;
    try { const response = await post('/api/data', { action: 'read', reference: { type: 'document', path: 'reactionStats/' + identity.key } }); if (response.ok) { const result = await response.json(); setReactions({ ...emptyReactions, ...result.documents[0]?.data?.counts }); } } catch { /* Stats remain optional. */ }
  }
  useEffect(() => { let active = true; post('/api/engagement', { kind, productIds: ids }).then(async r => { if (r.ok) { const result = await r.json(); if (active) setCounts(result); } }).catch(() => {}); void stats(); return () => { active = false; }; }, []);
  async function react(value: Reaction) {
    setBusy(true); setMessage('');
    try { if (!user) await login(); const response = await post('/api/reactions', { kind, productIds: ids, reaction: vote === value ? null : value }), result = await response.json(); if (!response.ok) throw Error(result.error || 'Não foi possível registrar sua reação.'); setVote(result.reaction); setMessage(result.reaction ? 'Sua reação foi registrada.' : 'Sua reação foi retirada.'); await stats(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível registrar sua reação.'); } finally { setBusy(false); }
  }
  const summary = reactionSummary(reactions);
  if (kind !== 'product' && !counts) return null;
  return <Ui><div className="engage"><div>{kind === 'product' && <><p>{summary.total ? summary.label : 'Você já usou este produto? Conte o que achou.'}</p><div className="engage-options">{reactionOptions(kind).map(option => <Button key={option.key} type={vote === option.key ? 'primary' : 'default'} aria-pressed={vote === option.key} disabled={busy} onClick={() => void react(option.key)}>{option.label}{reactions[option.key] > 0 && <small>{reactions[option.key]}</small>}</Button>)}</div></>}{message && <p role="status">{message}</p>}</div>
    {counts && <p className="engage-views"><strong>{integer(counts.views)}</strong> {counts.views === 1 ? 'visita' : 'visitas'}{counts.likes > 0 && <>, <strong>{integer(counts.likes)}</strong> {counts.likes === 1 ? 'favorito' : 'favoritos'}</>}{kind === 'product' && <small>{popularity(counts).label}. Mede interesse, não qualidade.</small>}</p>}</div></Ui>;
}
