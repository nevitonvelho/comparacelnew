# Comparacel Mobile — protótipo Flutter arquivado

O desenvolvimento foi redirecionado para React Native com Expo em `/home/neviton/code/appcomparacel`. Esta pasta foi preservada como referência.

Aplicativo Flutter com a logo e o mascote oficiais, Manrope local, violeta `#4933FF` e lima `#D0FF58`.

## Executar

```bash
flutter pub get
flutter run -d chrome
```

O endereço padrão é `https://comparacel.com.br`. Para outro ambiente:

```bash
flutter run -d chrome --dart-define=API_BASE_URL=https://seu-ambiente.example
```

Para testar contra o frontend local, inicie o Astro com a configuração de backend existente e use:

```bash
flutter run -d chrome --dart-define=API_BASE_URL=http://127.0.0.1:4321
```

Em Android/iOS, use `flutter run` com um dispositivo conectado. O domínio de produção usa HTTPS. Android tem permissão de internet em release; iOS usa a configuração padrão de HTTPS. A abertura de ofertas tem implementações Android, iOS e web, sem remover ou reconstruir parâmetros de afiliado.

## Dados reais

- `GET /api/catalog`: mesmo catálogo público do site, sem limite local de 244 produtos. A tela exibe 24 itens por vez, com busca e categorias sobre toda a resposta. Não é paginação no servidor.
- `GET /api/mobile?product=<id>`: histórico e detalhes públicos completos, com ofertas e especificações. O app também aceita a resposta anterior dessa rota quando `/api/catalog` já entrega a ficha completa (como no Astro atual).
- Ficha técnica agrupada, comparação de fichas, ofertas ordenadas por preço e botões com o link de afiliado original.
- Gráfico com o mínimo observado por dia, períodos de 30/90/180 dias ou todo o histórico disponível e controle para consultar cada ponto. Dados inválidos e futuros são descartados; não há preços sintéticos.
- Erros de conexão, histórico indisponível, catálogo vazio e produtos sem ficha/ofertas têm estados próprios. Não existe fallback para a exportação antiga.

Os produtos disponíveis seguem as regras públicas do site; rascunhos e itens retidos para revisão não são expostos. Produtos podem ficar fora do catálogo público por não terem ofertas válidas, mesmo existindo no banco administrativo.

## API no servidor

As alterações deste trabalho adicionam `product` à resposta de `server/api/mobile/route.ts`, reaproveitam o histórico de produtos mesclados e habilitam CORS público em `/api/catalog` para a prévia web. Publique o frontend Astro com essas alterações antes de testar a prévia Chrome contra produção. Não são necessárias credenciais administrativas no aplicativo.

Se a API de produção ainda retornar somente histórico, a ficha é obtida do catálogo completo da sessão. Se o catálogo for resumido, o app informa que a API de detalhes precisa ser atualizada, em vez de apresentar uma ficha incompleta como se não tivesse cadastro.

## Validação

```bash
flutter analyze
flutter test
flutter build web --no-web-resources-cdn
# Contrato do cliente sem depender de rede ou de dispositivo:
dart tool/check_api.dart
```

`tool/check_api.dart` verifica uma resposta com 1.300 produtos, especificações, preservação exata dos links de afiliado, descarte de ofertas inválidas, mínimo diário do histórico, compatibilidade da API e tratamento de falhas. Usa respostas simuladas, não comprova a disponibilidade de produção.

`test/mobile_layout_test.dart` cobre navegação com API simulada em 320/390/430 px. A execução padrão de widgets pode ser bloqueada em ambientes que proíbem sockets locais. O utilitário de capturas em `tool/render_preview.dart` permite conferência direta com o motor do Flutter; os dados de prévia são explicitamente simulados.

A autenticação, os alertas de preço e a persistência dos favoritos ainda não estão implementados. Assinatura e publicação nas lojas ainda não estão configuradas.

## Resultado desta implementação

Análise estática do Flutter, compilação Flutter web, compilação do frontend Astro e testes dos contratos mobile/histórico passaram. Capturas do detalhe em 320 px e do histórico/ficha em 390 px foram geradas com respostas simuladas, sem erros de renderização. O domínio de produção não pôde ser consultado por falta de resolução de DNS no ambiente. Android e iOS ainda precisam de validação em dispositivo; não foram compilados aqui.

## Imagens no navegador

As fotos podem vir de `api.comparacel.com.br` ou Firebase Storage. `productImage` usa `WebHtmlElementStrategy.fallback`: tenta a decodificação normal e recorre a um elemento HTML de imagem quando necessário. Isso permite exibir mídia pública mesmo quando o servidor de imagens não libera leitura dos bytes por CORS. Não corrige URL vazia, arquivo removido, erro de rede ou imagem que exige autenticação. Android e iOS continuam com o carregamento normal de imagens.
