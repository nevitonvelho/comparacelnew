<script lang="ts">
import Icon from './Icon.svelte';
import AccountNav from './AccountNav.svelte';
import { siteLink } from '../../lib/catalog-ui';
const categories = [['Celulares', '/celulares'], ['Notebooks', '/notebooks'], ['TVs', '/televisoes'], ['Fones de ouvido', '/fones-de-ouvido'], ['Smartwatches', '/smartwatches'], ['Todos os produtos', '/catalogo']];
</script>
<header id="topo" class="site-header">
  <div class="container navbar main-header">
    <a href="/" class="brand-link" aria-label="Comparacel — início"><img src="/brand/comparacel-user-logo.png" width="2172" height="724" alt="comparacel.com.br" fetchpriority="high" /></a>
    <form action={siteLink('/catalogo')} class="search-bar" role="search" aria-label="Buscar no catálogo">
      <Icon name="search" size={20} />
      <input class="input" type="search" name="q" placeholder="Busque produtos, marcas ou modelos..." aria-label="Busque produtos, marcas ou modelos" maxlength="200" required />
      <button class="btn search-submit" type="submit"><Icon name="search" size={15} /><span>Buscar</span></button>
    </form>
    <nav class="account-navigation" aria-label="Sua conta e comparação">
      <a href="/comparar" class="header-action"><Icon name="compare" size={23} /><span>Comparar</span><span class="badge compare-count" data-compare-count hidden>0</span></a>
      <AccountNav />
    </nav>
  </div>
  <div class="navigation-band">
    <nav class="container main-navigation" aria-label="Navegação principal">
      <details class="dropdown category-dropdown">
        <summary class="btn btn-ghost categories-trigger"><Icon name="menu" size={17} />Todas as categorias<Icon name="chevron" size={13} /></summary>
        <ul class="menu dropdown-content category-menu">{#each categories as [name,path]}<li><a href={siteLink(path)}>{name}</a></li>{/each}</ul>
      </details>
      <a href={siteLink('/comunidade')}><Icon name="compare" size={16} />Mais comparados</a>
      <a href={siteLink('/mais-acessados')}><Icon name="chart" size={16} />50 mais acessados</a>
      <a href="/catalogo"><Icon name="tag" size={16} />Ofertas</a>
      <a href={siteLink('/catalogo#lojas')}><Icon name="heart" size={16} />Lojas</a>
      <a href={siteLink('/blog')}><Icon name="bag" size={16} />Guias de compra</a>
      <span class="nav-tagline"><Icon name="check" size={15} />Compare antes. Escolha melhor.</span>
    </nav>
  </div>
</header>
