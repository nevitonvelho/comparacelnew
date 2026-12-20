import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Empty, Progress, Skeleton, Tag } from 'antd';
import { cloneElement, useId, useState, type AnchorHTMLAttributes, type ReactElement, type ReactNode } from 'react';
import { go, imageUrl } from './core';

/** Link inside the panel. Keeps real href, so new-tab and copy-link work. */
export function A({ href = '', onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={href} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); void go(href);
  }} {...props} />;
}
/** Button that navigates inside the panel. */
export const GoButton = ({ href, ...props }: { href: string } & React.ComponentProps<typeof Button>) =>
  <Button href={href} onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); void go(href); }} {...props} />;

export function PageHead({ title, text, back, children }: { title: string; text?: ReactNode; back?: [string, string]; children?: ReactNode }) {
  return <header className="page-head"><div>
    {back && <A className="back" href={back[0]}><ArrowLeftOutlined /> {back[1]}</A>}
    <h1>{title}</h1>{text && <p>{text}</p>}
  </div>{children && <div className="actions">{children}</div>}</header>;
}
export const Panel = ({ title, extra, text, children, className = '' }: { title?: ReactNode; extra?: ReactNode; text?: ReactNode; children?: ReactNode; className?: string }) =>
  <Card className={`panel ${className}`} title={title && <h2>{title}</h2>} extra={extra}>{text && <p className="lead">{text}</p>}{children}</Card>;

/** Label + control. The control receives the id, so the label always names it. */
export function Field({ label, hint, required, children, className = '' }: { label: ReactNode; hint?: ReactNode; required?: boolean; children: ReactElement<any>; className?: string }) {
  const id = useId();
  return <div className={`field ${className}`}><label htmlFor={id} id={`${id}-label`}>{label}{required && <i aria-hidden="true"> *</i>}</label>
    {cloneElement(children, { id, 'aria-labelledby': `${id}-label`, ...(hint ? { 'aria-describedby': `${id}-hint` } : {}), ...(required ? { 'aria-required': true } : {}) })}
    {hint && <small id={`${id}-hint`}>{hint}</small>}</div>;
}
export function Thumb({ src, size = 48, alt = '' }: { src?: unknown; size?: number; alt?: string }) {
  const url = imageUrl(src), [failed, setFailed] = useState('');
  return <span className="thumb" style={{ width: size, height: size }}>{url && failed !== url
    ? <img src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(url)} />
    : <PictureOutlined title="Sem foto" />}</span>;
}
export const Live = ({ active }: { active: boolean }) => <Tag color={active ? 'success' : 'default'}>{active ? 'Publicado' : 'Fora da vitrine'}</Tag>;
export const Stat = ({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode }) =>
  <div className="stat">{icon && <span className="stat-icon">{icon}</span>}<div><span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</div></div>;

export function Loadable({ state, empty, children }: { state: { data?: unknown; error?: string; loading: boolean; reload: () => void }; empty?: string; children: ReactNode }) {
  if (state.error) return <Alert type="error" showIcon title="Não foi possível carregar" description={state.error} action={<Button onClick={state.reload}>Tentar de novo</Button>} />;
  if (!state.data) return <Skeleton active paragraph={{ rows: 5 }} />;
  return empty && Array.isArray(state.data) && !state.data.length ? <Empty description={empty} /> : <>{children}</>;
}
/** Progress of a queue, with the running state spelled out. */
export const QueueProgress = ({ done, total, running, children }: { done: number; total: number; running: boolean; children?: ReactNode }) => total ? <div className="queue" role="status">
  <Progress percent={Math.round(done / total * 100)} status={running ? 'active' : 'normal'} showInfo={false} />
  <p>{children}{running && <Tag color="processing">Em andamento</Tag>}</p>
</div> : null;
