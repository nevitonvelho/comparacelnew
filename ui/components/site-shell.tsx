"use client";
import { publicProductSlug } from "@/lib/product-model";

import AppBar from "@mui/material/AppBar";
import Button from "@mui/material/Button";
import InputBase from "@mui/material/InputBase";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Badge from "@mui/material/Badge";
import { useState, useEffect, type CSSProperties } from "react";
import { institutionalPages } from "@/lib/institutional";
import { UiIcon } from "./icons";
import { AffiliateDisclosure } from "./affiliate-link";
import { AppDownloads } from "./app-downloads";
import Image from "@/ui/image";
import Form from "@/ui/form";
import Link from "@/ui/link";
import { usePathname } from "@/ui/navigation";
import { useCatalog } from "./catalog-provider";
import { ProductImage } from "./product-image";
import { AuthControl } from "./user-actions";
import { comparisonSlug } from "@/lib/product-model";

export function Logo() {
  return <Link href="/" className="logo" aria-label="ComparaCel — início"><Image src="/brand/comparacel-logo-2026.png" alt="ComparaCel" fill sizes="250px" style={{ objectFit: "cover", objectPosition: "center", transform: "scale(1.04)" }} preload /></Link>;
}
export function Header() {
  useEffect(() => {
    const header = document.getElementById("site-header");
    if (!header) return;
    const update = () => document.documentElement.style.setProperty("--header-height", `${header.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  const pathname = usePathname();
  const { selected, categorySettings } = useCatalog();
  const [categoryAnchor, setCategoryAnchor] = useState<HTMLElement | null>(null);
  return <AppBar id="site-header" component="header" position="sticky" color="inherit" elevation={0} className="site-header material-site-header">
    <div className="header material-header"><Logo />
      <Form action="/catalogo" role="search" aria-label="Buscar no catálogo" className="material-header-search">
        <UiIcon name="search" /><InputBase id="header-product-search" type="search" name="q" placeholder="Busque produtos, marcas ou modelos" fullWidth inputProps={{ "aria-label": "Buscar produtos ou marcas", maxLength: 200 }} />
        <Button type="submit" variant="contained" color="primary" aria-label="Buscar"><span>Buscar</span><UiIcon name="right" /></Button>
      </Form><AuthControl />
    </div>
    <div className="material-nav-band"><nav className="material-header-nav" aria-label="Navegação principal">
      <Button id="header-categories" startIcon={<UiIcon name="product" />} endIcon={<UiIcon name="down" />} aria-controls={categoryAnchor ? "header-category-menu" : undefined} aria-haspopup="menu" aria-expanded={Boolean(categoryAnchor)} onClick={event => setCategoryAnchor(event.currentTarget)}>Categorias</Button>
      <Menu id="header-category-menu" anchorEl={categoryAnchor} open={Boolean(categoryAnchor)} onClose={() => setCategoryAnchor(null)} slotProps={{list:{"aria-labelledby":"header-categories"},paper:{className:"material-category-menu"}}}>
        <MenuItem component={Link} href="/catalogo" onClick={()=>setCategoryAnchor(null)}>Todos os produtos</MenuItem>
        {categorySettings.categories.filter(category=>category.showOnHome).map(category=><MenuItem component={Link} href={`/${category.id}`} key={category.id} onClick={()=>setCategoryAnchor(null)}>{category.name}</MenuItem>)}
      </Menu>
      <Button component={Link} href="/comunidade" startIcon={<UiIcon name="compare" />} aria-current={pathname.startsWith("/comunidade")?"page":undefined}>Mais comparados</Button>
      <Button component={Link} href="/mais-acessados" startIcon={<UiIcon name="chart" />} aria-current={pathname.startsWith("/mais-acessados")?"page":undefined} className="header-ranking-link">50 mais acessados</Button>
      <Button component={Link} href="/comparar" startIcon={<Badge badgeContent={selected.length} color="secondary"><UiIcon name="compare" /></Badge>} aria-current={pathname.startsWith("/comparar")?"page":undefined}><span>Comparar<span className="header-compare-suffix"> produtos</span></span></Button>
      <Button component={Link} href="/catalogo#lojas" startIcon={<UiIcon name="store" />}>Lojas</Button>
      <Button component={Link} href="/blog" startIcon={<UiIcon name="bookmark" />} className="header-blog-link" aria-current={pathname.startsWith("/blog")?"page":undefined}>Guias<span className="header-guide-suffix"> de compra</span></Button>
      <span className="header-tagline"><UiIcon name="check" /> Compare antes. Escolha melhor.</span>
    </nav></div>
  </AppBar>;
}
export function Footer() {
  const pathname = usePathname();
  const { categorySettings } = useCatalog();
  const categories=categorySettings.categories.filter(category=>category.showOnHome).slice(0,6);
  return <footer className="site-footer" style={{ backgroundColor: "var(--brand-blue, #473bf0)", color: "#fff", "--muted": "#e1ddff", "--line": "#ffffff26" } as CSSProperties}><div className="footer-inner">
    <div className="footer-intro"><div><span className="eyebrow">COMPARE ANTES DE ESCOLHER</span><h2>Sua próxima escolha começa aqui.</h2></div><Link href="/catalogo" className="button primary">Explorar produtos <UiIcon name="right" /></Link></div>
    <div className="footer-grid">
      <div className="footer-brand"><Logo /><p>Preços, ofertas e fichas técnicas no mesmo lugar. Encontre as diferenças que fazem sentido para você.</p><Link href="/comparar" className="footer-brand-link">Montar uma comparação <UiIcon name="right" /></Link></div>
      <nav className="footer-nav" aria-label="Explore o Comparacel"><h3>Explore</h3><Link href="/">Início</Link><Link href="/catalogo">Todos os produtos</Link><Link href="/comparar">Comparar produtos</Link><Link href="/comunidade">Mais comparados</Link><Link href="/mais-acessados">50 mais acessados</Link><Link href="/blog">Guias de compra</Link><Link href="/minha-conta">Minha conta e favoritos</Link></nav>
      <nav className="footer-nav" aria-label="Categorias no rodapé"><h3>Categorias</h3>{categories.map(category=><Link key={category.id} href={`/${category.id}`}>{category.name}</Link>)}<Link href="/catalogo" className="footer-all-categories">Ver todas as categorias <UiIcon name="right" /></Link></nav>
    </div>
    <nav className="footer-institutional" aria-label="Informações institucionais">{institutionalPages.map(page => <Link key={page.path} href={page.path} aria-current={pathname === page.path ? "page" : undefined}>{page.title}</Link>)}<Link href="/blog/sobre" aria-current={pathname === "/blog/sobre" ? "page" : undefined}>Sobre o blog e critérios editoriais</Link></nav>
    <AppDownloads />
    <AffiliateDisclosure />
    <div className="footer-bottom"><small>© {new Date().getFullYear()} Comparacel</small><p>Preços e disponibilidade podem mudar. Confirme as condições na loja antes de comprar.</p><a href="#conteudo" className="footer-back-top">Voltar ao conteúdo ↑</a></div>
  </div></footer>;
}
export function ComparisonBar() {
  const { selected, products, toggle, clear, message } = useCatalog();
  const pathname = usePathname();
  const selection = selected.map(id => products.find(product => product.id === id)).filter(product => product !== undefined);
  if (!selection.length || pathname.startsWith("/comparar")) return <span className="sr-only" role="status">{message}</span>;
  return <aside className="comparison-bar" aria-label="Produtos para comparar">
    <div className="bar-heading"><strong><UiIcon name="compare" /> Comparar</strong><small>{selection.length} de 2 produtos</small><span className="sr-only" role="status">{message}</span></div>
    <div className="bar-products">{selection.map(product=><article className="bar-product" key={product.id}>
      <Link href={`/produto/${publicProductSlug(product.id)}`} className="bar-photo" aria-label={`Ver ${product.name}`}><ProductImage name={product.name} url={product.imageUrl} sizes="48px" /></Link>
      <Link href={`/produto/${publicProductSlug(product.id)}`} className="bar-product-name" title={product.name}>{product.name}</Link>
      <button className="bar-remove" onClick={()=>toggle(product)} aria-label={`Remover ${product.name} da comparação`} title="Remover da comparação"><UiIcon name="close" /></button>
    </article>)}{selection.length===1&&<Link href={`/catalogo?categoria=${selection[0].category}`} className="bar-product bar-empty"><span className="bar-empty-icon"><UiIcon name="add" /></span><span>Escolha o segundo<br />produto</span></Link>}</div>
    <div className="bar-actions"><button onClick={clear} className="bar-clear">Limpar</button><Link className="button primary" href={selection.length===2?`/comparar/${comparisonSlug(selected)}`:"/comparar"}>{selection.length===2?"Ver comparação":"Escolher segundo"}<UiIcon name="right" /></Link></div>
  </aside>;
}
