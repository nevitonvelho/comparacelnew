import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'catalog_api.dart';
import 'product_detail.dart';
import 'comparison_specs.dart';

const violet = Color(0xFF4933FF);
const lime = Color(0xFFD0FF58);
const ink = Color(0xFF171635);
const muted = Color(0xFF71718E);
const surface = Color(0xFFF6F6FB);

void main() => runApp(const ComparacelApp());

class ComparacelApp extends StatelessWidget {
  final CatalogApi? api;
  const ComparacelApp({super.key, this.api});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Comparacel',
    debugShowCheckedModeBanner: false,
    locale: const Locale('pt', 'BR'),
    supportedLocales: const [Locale('pt', 'BR')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: ThemeData(
      useMaterial3: true,
      fontFamily: 'Manrope',
      scaffoldBackgroundColor: surface,
      colorScheme: ColorScheme.fromSeed(
        seedColor: violet,
        primary: violet,
        secondary: lime,
        surface: Colors.white,
      ),
      textTheme: ThemeData.light().textTheme.apply(
        fontFamily: 'Manrope',
        bodyColor: ink,
        displayColor: ink,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: violet,
          foregroundColor: Colors.white,
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
        ),
      ),
    ),
    home: AppShell(api: api),
  );
}

class AppShell extends StatefulWidget {
  final CatalogApi? api;
  const AppShell({super.key, this.api});
  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  late final CatalogApi api;
  List<Product> products = [];
  bool loading = true;
  String? catalogError;
  int visibleCount = 24;
  int _loadVersion = 0;
  @override
  void initState() {
    super.initState();
    api = widget.api ?? CatalogApi();
    loadCatalog();
  }

  Future<void> loadCatalog() async {
    final version = ++_loadVersion;
    setState(() {
      loading = true;
      catalogError = null;
    });
    try {
      final items = await api.catalog();
      if (!mounted || version != _loadVersion) return;
      setState(() {
        products = items;
        loading = false;
      });
    } catch (error) {
      if (!mounted || version != _loadVersion) return;
      setState(() {
        loading = false;
        catalogError = '$error'.replaceFirst('Exception: ', '');
      });
    }
  }

  int tab = 0;
  String category = 'Todos', query = '';
  final Set<Product> saved = {}, selected = {};
  final search = TextEditingController();
  @override
  void dispose() {
    if (widget.api == null) api.close();
    search.dispose();
    super.dispose();
  }

  void toggle(Set<Product> set, Product p) {
    if (identical(set, selected) && !set.contains(p) && set.length >= 2) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Remova um produto antes de selecionar outro.'),
        ),
      );
      return;
    }
    if (identical(set, selected) &&
        !set.contains(p) &&
        set.isNotEmpty &&
        set.first.categoryId != p.categoryId) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Escolha dois produtos da mesma categoria.'),
        ),
      );
      return;
    }
    setState(() => set.contains(p) ? set.remove(p) : set.add(p));
  }

  void detail(Product p) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => ProductDetailPage(
        api: api,
        initial: p,
        onCompare: (item) {
          if (!selected.contains(item)) toggle(selected, item);
          setState(() => tab = 1);
        },
      ),
    ),
  );
  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      bottom: false,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 600),
          child: IndexedStack(
            index: tab,
            children: [
              RefreshIndicator(onRefresh: loadCatalog, child: home()),
              comparison(),
              favorites(),
              account(),
            ],
          ),
        ),
      ),
    ),
    bottomNavigationBar: NavigationBar(
      selectedIndex: tab,
      onDestinationSelected: (value) => setState(() => tab = value),
      backgroundColor: Colors.white,
      indicatorColor: const Color(0xFFEEEBFF),
      destinations: [
        const NavigationDestination(
          icon: Icon(Icons.home_outlined),
          selectedIcon: Icon(Icons.home_rounded, color: violet),
          label: 'Início',
        ),
        NavigationDestination(
          icon: Badge(
            isLabelVisible: selected.isNotEmpty,
            label: Text('${selected.length}'),
            child: const Icon(Icons.compare_arrows_rounded),
          ),
          label: 'Comparar',
        ),
        const NavigationDestination(
          icon: Icon(Icons.favorite_border_rounded),
          selectedIcon: Icon(Icons.favorite_rounded, color: violet),
          label: 'Salvos',
        ),
        const NavigationDestination(
          icon: Icon(Icons.person_outline_rounded),
          selectedIcon: Icon(Icons.person_rounded, color: violet),
          label: 'Conta',
        ),
      ],
    ),
  );

  Widget home() {
    final visible = products
        .where(
          (p) =>
              (category == 'Todos' || p.category == category) &&
              '${p.name} ${p.details}'.toLowerCase().contains(
                query.toLowerCase(),
              ),
        )
        .toList();
    final labels = [
      'Todos',
      ...(products.isEmpty
          ? categoryLabels.values
          : products.map((p) => p.category).toSet()),
    ];
    return CustomScrollView(
      key: const PageStorageKey('home'),
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        if (loading) const SliverToBoxAdapter(child: LinearProgressIndicator()),
        if (catalogError != null)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                children: [
                  Text(catalogError!),
                  TextButton(
                    onPressed: loadCatalog,
                    child: const Text('Tentar novamente'),
                  ),
                ],
              ),
            ),
          ),
        SliverToBoxAdapter(
          child: Container(
            padding: const EdgeInsets.fromLTRB(22, 12, 22, 24),
            decoration: const BoxDecoration(
              color: violet,
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Image.asset(
                      'assets/logo.png',
                      width: 164,
                      height: 58,
                      fit: BoxFit.contain,
                    ),
                    const Spacer(),
                    IconButton.filledTonal(
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.white.withValues(alpha: .13),
                        foregroundColor: Colors.white,
                      ),
                      tooltip: 'Sobre os alertas',
                      icon: const Icon(Icons.notifications_none_rounded),
                      onPressed: () => showModalBottomSheet<void>(
                        context: context,
                        showDragHandle: true,
                        builder: (_) => const Padding(
                          padding: EdgeInsets.fromLTRB(24, 0, 24, 32),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Seus alertas de preço',
                                style: TextStyle(
                                  fontSize: 24,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              SizedBox(height: 12),
                              Text(
                                'Na versão conectada, você poderá acompanhar produtos e receber avisos quando o preço baixar.',
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                const Text(
                  'Sua próxima boa escolha\ncomeça aqui.',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 26,
                    height: 1.2,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -.8,
                  ),
                ),
                const SizedBox(height: 20),
                TextField(
                  controller: search,
                  onChanged: (value) => setState(() {
                    query = value;
                    visibleCount = 24;
                  }),
                  decoration: InputDecoration(
                    hintText: 'O que você quer comparar?',
                    hintStyle: const TextStyle(color: muted, fontSize: 13),
                    prefixIcon: const Icon(Icons.search_rounded, color: violet),
                    suffixIcon: query.isNotEmpty
                        ? IconButton(
                            tooltip: 'Limpar busca',
                            icon: const Icon(Icons.close),
                            onPressed: () {
                              search.clear();
                              setState(() => query = '');
                            },
                          )
                        : null,
                    filled: true,
                    fillColor: Colors.white,
                    contentPadding: const EdgeInsets.symmetric(vertical: 16),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(22, 24, 22, 0),
            child: Column(
              children: [
                Container(
                  width: double.infinity,
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(
                    color: const Color(0xFFEEEBFF),
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: LayoutBuilder(
                    builder: (context, box) => SizedBox(
                      height: box.maxWidth < 320 ? 210 : 190,
                      child: Stack(
                        children: [
                          Positioned(
                            right: -42,
                            bottom: -70,
                            child: Container(
                              width: 220,
                              height: 220,
                              decoration: const BoxDecoration(
                                color: Color(0xFFE2DCFF),
                                shape: BoxShape.circle,
                              ),
                            ),
                          ),
                          Positioned(
                            right: -26,
                            bottom: -8,
                            child: ExcludeSemantics(
                              child: Image.asset(
                                'assets/mascot.webp',
                                width: box.maxWidth * .42,
                                height: 185,
                                fit: BoxFit.contain,
                              ),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.all(20),
                            child: SizedBox(
                              width: box.maxWidth * .6,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'ESCOLHA COM CONFIANÇA',
                                    style: TextStyle(
                                      fontSize: 9,
                                      color: violet,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 1,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  const Text(
                                    'Compare mais.\nDecida melhor.',
                                    style: TextStyle(
                                      fontSize: 23,
                                      height: 1.12,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: -.8,
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  FilledButton(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: lime,
                                      foregroundColor: ink,
                                      minimumSize: const Size(0, 42),
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 12,
                                      ),
                                    ),
                                    onPressed: () => setState(() => tab = 1),
                                    child: const Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          'Vamos comparar',
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                        SizedBox(width: 6),
                                        Icon(
                                          Icons.arrow_forward_rounded,
                                          size: 16,
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 26),
                sectionTitle('Explore por categoria'),
                const SizedBox(height: 14),
              ],
            ),
          ),
        ),
        SliverToBoxAdapter(
          child: SizedBox(
            height: 88,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 22),
              scrollDirection: Axis.horizontal,
              itemCount: labels.length,
              separatorBuilder: (_, _) => const SizedBox(width: 12),
              itemBuilder: (context, index) {
                const icons = {
                  'Todos': Icons.grid_view_rounded,
                  'Celulares': Icons.smartphone_rounded,
                  'Notebooks': Icons.laptop_mac_rounded,
                  'TVs': Icons.tv_rounded,
                  'Áudio': Icons.headphones_rounded,
                  'Geladeiras': Icons.kitchen_outlined,
                  'Climatização': Icons.ac_unit_rounded,
                  'Lavadoras': Icons.local_laundry_service_outlined,
                  'Fogões': Icons.countertops_outlined,
                  'Micro-ondas': Icons.microwave_outlined,
                  'Aspiradores': Icons.cleaning_services_outlined,
                  'Cafeteiras': Icons.coffee_outlined,
                };
                final active = category == labels[index];
                return SizedBox(
                  width: 78,
                  child: Column(
                    children: [
                      SizedBox(
                        width: 58,
                        height: 56,
                        child: Material(
                          color: active ? violet : Colors.white,
                          borderRadius: BorderRadius.circular(18),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(18),
                            onTap: () => setState(() {
                              category = labels[index];
                              visibleCount = 24;
                            }),
                            child: Icon(
                              icons[labels[index]] ??
                                  Icons.shopping_bag_outlined,
                              color: active ? Colors.white : muted,
                              size: 25,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        labels[index],
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: active
                              ? FontWeight.w800
                              : FontWeight.w500,
                          color: active ? violet : muted,
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(22, 22, 22, 14),
            child: sectionTitle(
              'No seu radar',
              trailing: '${visible.length} ${visible.length == 1 ? 'produto' : 'produtos'}',
            ),
          ),
        ),
        if (visible.isEmpty && !loading && catalogError == null)
          const SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'Nenhum produto encontrado. Experimente outra busca ou categoria.',
              ),
            ),
          ),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 22),
          sliver: SliverLayoutBuilder(
            builder: (context, constraints) => SliverGrid(
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: constraints.crossAxisExtent > 340 ? 2 : 1,
                mainAxisExtent: 333,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
              ),
              delegate: SliverChildBuilderDelegate(
                (context, index) => productCard(visible[index]),
                childCount: visible.length < visibleCount
                    ? visible.length
                    : visibleCount,
              ),
            ),
          ),
        ),
        if (visible.length > visibleCount)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: FilledButton(
                onPressed: () => setState(() => visibleCount += 24),
                child: Text(
                  'Mostrar mais (${visibleCount} de ${visible.length})',
                ),
              ),
            ),
          ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Material(
              color: ink,
              borderRadius: BorderRadius.circular(22),
              child: InkWell(
                borderRadius: BorderRadius.circular(22),
                onTap: () => setState(() => tab = 1),
                child: const Padding(
                  padding: EdgeInsets.all(20),
                  child: Row(
                    children: [
                      Icon(Icons.compare_arrows_rounded, color: lime, size: 32),
                      SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Na dúvida entre dois?',
                              style: TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                                fontSize: 15,
                              ),
                            ),
                            SizedBox(height: 4),
                            Text(
                              'Coloque lado a lado e escolha.',
                              style: TextStyle(
                                color: Color(0xFFCECAE4),
                                fontSize: 11,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.arrow_forward_rounded, color: lime, size: 20),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        const SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(24, 0, 24, 24),
            child: Text(
              'Preços e disponibilidade podem mudar. Confirme na loja.\nPodemos receber comissão por compras feitas pelos links, sem custo extra para você.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 10, color: muted, height: 1.6),
            ),
          ),
        ),
      ],
    );
  }

  Widget sectionTitle(String text, {String? trailing}) => Row(
    children: [
      Expanded(
        child: Text(
          text,
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            letterSpacing: -.5,
          ),
        ),
      ),
      if (trailing != null)
        Text(trailing, style: const TextStyle(fontSize: 10, color: muted)),
    ],
  );

  Widget productCard(Product p) => Container(
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(22),
      border: Border.all(color: const Color(0xFFEAE8F4)),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          height: 151,
          child: Stack(
            children: [
              Positioned.fill(
                child: InkWell(
                  onTap: () => detail(p),
                  borderRadius: BorderRadius.circular(22),
                  child: Padding(
                    padding: const EdgeInsets.all(17),
                    child: productImage(p),
                  ),
                ),
              ),
              Positioned(
                right: 4,
                top: 4,
                child: IconButton(
                  tooltip: saved.contains(p)
                      ? 'Remover dos salvos'
                      : 'Salvar produto',
                  onPressed: () => toggle(saved, p),
                  icon: Icon(
                    saved.contains(p)
                        ? Icons.favorite_rounded
                        : Icons.favorite_border_rounded,
                    size: 20,
                    color: saved.contains(p) ? violet : muted,
                  ),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  p.name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  p.details,
                  style: const TextStyle(color: muted, fontSize: 10),
                ),
                const Spacer(),
                const Text(
                  'Menor preço cadastrado',
                  style: TextStyle(color: muted, fontSize: 10),
                ),
                Text(
                  p.price,
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -.8,
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFFEEEBFF),
                      foregroundColor: violet,
                      minimumSize: const Size(0, 38),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                    onPressed: () => detail(p),
                    child: const Text(
                      'Explorar produto',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );

  Widget page(String title, String subtitle, List<Widget> children) => ListView(
    padding: const EdgeInsets.all(22),
    children: [
      const SizedBox(height: 12),
      Text(
        title,
        style: const TextStyle(
          fontSize: 30,
          fontWeight: FontWeight.w800,
          letterSpacing: -1,
        ),
      ),
      const SizedBox(height: 8),
      Text(subtitle, style: const TextStyle(color: muted, height: 1.5)),
      const SizedBox(height: 28),
      ...children,
    ],
  );
  Widget comparison() => page(
    'Lado a lado.',
    'Uma escolha fica mais fácil quando você compara.',
    [
      TextButton.icon(
        onPressed: () => setState(() => tab = 0),
        icon: const Icon(Icons.add),
        label: const Text('Escolher produtos no catálogo'),
      ),
      if (selected.length < 2)
        const Padding(
          padding: EdgeInsets.all(12),
          child: Text(
            'Selecione dois produtos para começar.',
            style: TextStyle(color: muted),
          ),
        ),
      if (selected.length == 2)
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Column(
            children: [
              sectionTitle('Sua comparação'),
              const SizedBox(height: 20),
              const Text('Preços cadastrados', style: TextStyle(color: muted)),
              const SizedBox(height: 12),
              Row(
                children: selected
                    .map(
                      (p) => Expanded(
                        child: Column(
                          children: [
                            Text(
                              p.name,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              p.price,
                              style: const TextStyle(
                                color: violet,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                    .toList(),
              ),
              const SizedBox(height: 20),
              const Text(
                'Abra um produto para consultar a ficha técnica, as ofertas das lojas e o histórico de preços.',
                style: TextStyle(color: muted, fontSize: 12),
              ),
            ],
          ),
        ),
      if (selected.length == 2)
        ComparisonSpecs(api: api, products: selected.toList()),
      ...products
          .where((p) => selected.contains(p))
          .map(
            (p) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Card(
                color: Colors.white,
                elevation: 0,
                child: CheckboxListTile(
                  secondary: productImage(p, width: 44, height: 64),
                  title: Text(
                    p.name,
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(p.details),
                      TextButton(
                        onPressed: () => detail(p),
                        child: const Text('Ver ficha e ofertas'),
                      ),
                    ],
                  ),
                  value: selected.contains(p),
                  onChanged: selected.length >= 2 && !selected.contains(p)
                      ? null
                      : (_) => toggle(selected, p),
                ),
              ),
            ),
          ),
    ],
  );
  Widget favorites() => page(
    'Suas boas escolhas.',
    'Guarde os produtos que você quer acompanhar.',
    [
      if (saved.isEmpty)
        empty(
          Icons.favorite_border_rounded,
          'Seu próximo favorito está por aí.',
          'Toque no coração de um produto para salvar.',
          'Explorar produtos',
        ),
      ...saved.map(
        (p) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: SizedBox(height: 333, child: productCard(p)),
        ),
      ),
    ],
  );
  Widget account() =>
      page('Seu espaço.', 'Tudo o que ajuda você a escolher melhor.', [
        Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: const Color(0xFFEEEBFF),
            borderRadius: BorderRadius.circular(24),
          ),
          child: const Column(
            children: [
              CircleAvatar(
                radius: 32,
                backgroundColor: violet,
                child: Icon(
                  Icons.person_outline_rounded,
                  color: Colors.white,
                  size: 32,
                ),
              ),
              SizedBox(height: 16),
              Text(
                'Bem-vindo ao Comparacel',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
              ),
              SizedBox(height: 8),
              Text(
                'Na versão conectada, sua conta reunirá favoritos, comparações e alertas de preço.',
                textAlign: TextAlign.center,
                style: TextStyle(color: muted, height: 1.6),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        ListTile(
          leading: const Icon(Icons.favorite_border_rounded, color: violet),
          title: const Text('Meus produtos salvos'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => setState(() => tab = 2),
        ),
        ListTile(
          leading: const Icon(Icons.compare_arrows_rounded, color: violet),
          title: const Text('Minha comparação'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => setState(() => tab = 1),
        ),
        const SizedBox(height: 20),
        const Text(
          'Prévia de layout • Conta e autenticação ainda não conectadas.',
          style: TextStyle(color: muted, fontSize: 12),
        ),
      ]);
  Widget empty(
    IconData icon,
    String title,
    String description,
    String action,
  ) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 48),
    child: Column(
      children: [
        Icon(icon, size: 54, color: violet),
        const SizedBox(height: 20),
        Text(
          title,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        Text(
          description,
          textAlign: TextAlign.center,
          style: const TextStyle(color: muted),
        ),
        const SizedBox(height: 24),
        FilledButton(
          onPressed: () => setState(() => tab = 0),
          child: Text(action),
        ),
      ],
    ),
  );
}
