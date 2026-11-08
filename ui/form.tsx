import type { FormHTMLAttributes } from 'react';
export default function Form({ prefetch, replace, scroll, ...props }: FormHTMLAttributes<HTMLFormElement> & { prefetch?: unknown; replace?: unknown; scroll?: unknown }) { return <form {...props} />; }
