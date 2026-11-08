import { publicProductSlug } from "@/lib/product-model";
import Link from "@/ui/link";
import type { SeoFields } from "@/lib/seo-workbench";

export function SeoEditorial({ sections = [], links = [] }: { sections?: SeoFields["sections"]; links?: SeoFields["internalLinks"] }) {
  if (!sections.length && !links.length) return null;
  return <div className="seo-editorial-sections">{sections.map((section, index) => <section key={index}><h2>{section.heading}</h2><div className="seo-editorial-text">{section.body}</div></section>)}{links.length > 0 && <nav aria-label="Continue pesquisando"><h2>Continue pesquisando</h2><ul>{links.filter(link => /^\/(produto\/[a-z0-9-]+|[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(link.path)).map((link, index) => <li key={index}><Link href={link.path.startsWith("/produto/") ? `/produto/${publicProductSlug(link.path.slice(9))}` : link.path}>{link.label}</Link></li>)}</ul></nav>}</div>;
}
