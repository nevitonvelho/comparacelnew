import type { ScriptHTMLAttributes } from 'react';
export default function Script({ strategy, ...props }: ScriptHTMLAttributes<HTMLScriptElement> & { strategy?: unknown }) { return <script {...props} />; }
