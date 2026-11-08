# Correspondência de anúncios no Laravel

## Estrutura verificada

O frontend e a extensão estão neste projeto. O backend é o `backend-go`, em PostgreSQL; o Laravel saiu de produção em 01/11/2026 e o overlay `deploy/laravel-admin` foi removido do repositório em 08/11/2026 (recuperável pelo histórico do Git). A coleta acontece no navegador da extensão ou nos coletores Node (`admin-import-*`); não há um coletor no backend que possa simplesmente receber uma regra nova.

O catálogo usa `products.data` com a projeção de campos de consulta e documentos compatíveis em `firebase_documents`. Cada produto contém `offers[]`, com um identificador estável, loja, `external_id`, afiliado, preço e disponibilidade. `adminImportSources/{origem}-{identificador}` guarda o vínculo do anúncio. Essa estrutura foi preservada: não há uma segunda tabela canônica de ofertas competindo com ela.

A correspondência passa a ser executada em PHP, por `ProductMatchingService`. Tanto `verifyExtensionOffer` quanto `findImportProduct` usam o endpoint interno autenticado do Laravel. A gravação continua no fluxo transacional existente (`saveAdminProduct` → `DocumentStore`).

O OpenSearch já existia no serviço Node. O Laravel agora lê as mesmas variáveis `OPENSEARCH_*` e consulta o índice existente por HTTP, sem SDK novo, serviço pago ou reindexação destrutiva.

## Fluxo

1. Identificador externo **e origem**: consulta a projeção de anúncios e o mapeamento existente. Divergências explícitas de versão continuam impedindo uma atualização incorreta.
2. EAN/GTIN com dígito verificador válido, fabricante + MPN ou modelo. Campos como `Nome do modelo`, `Modelo`, `Número do modelo` e modelos no título são reconhecidos. `TRES`, `3 Corações` e `Três Corações` são normalizados.
3. Sem prova exata, OpenSearch recupera candidatos pelo título. Há recuperação SQL limitada quando o OpenSearch não está configurado. Os dados comparados sempre vêm do banco principal; documentos do índice não autorizam vínculos.
4. O PHP compara marca, modelo, categoria, condição, tipo de item e variantes. Cor e voltagem, capacidade e tamanho distintos são vetos. Acessórios não são vinculados ao produto principal. Ausência vira `unknown`, não conflito. Sem atributos críticos suficientes, o caso fica pendente.
5. `matched`: reutiliza a ficha; `pending`: registra revisão e não cria/grava uma oferta; `new`: retorna uma identidade de criação estável e segue a criação de rascunho existente.

`score` são **pontos de evidência**, não uma probabilidade. `candidates[].opensearch_score` é o ranking bruto e pode ser maior que 100. Ele não entra na pontuação nem vence divergências técnicas. Dois candidatos próximos ficam pendentes pelo limiar de margem.

A repetição reutiliza o mesmo anúncio/oferta. Criações concorrentes com identidade equivalente usam o mesmo ID determinístico; conflitos de revisão recarregam a ficha antes de tentar novamente. Não se redireciona silenciosamente um anúncio já mapeado para outro produto. Coletar o mesmo preço novamente atualiza a conferência, mas não duplica o histórico de preço.

## Instalação

Copie o overlay para o projeto Laravel completo, preservando o restante da aplicação, e publique o frontend/worker que contém `lib/catalog-matching.ts` **depois** de preparar o Laravel:

```bash
php artisan migrate --path=database/migrations/2026_10_25_100648_create_catalog_matching_tables.php --force
php artisan catalog:matching-index --chunk=200
php artisan config:cache
php artisan route:cache
```

A migração cria somente tabelas auxiliares `catalog_match_products`, `catalog_match_keys`, `catalog_match_decisions` e `catalog_match_reviews`. Não altera nem apaga produtos, ofertas ou documentos. Não é necessário executar `rollback` para desativar a funcionalidade. A aplicação antiga pode continuar lendo o catálogo.

O comando cria uma projeção local dos registros existentes. Após isso, gravações/remoções de produto pelo `DocumentStore` atualizam a projeção na mesma transação. Execute o comando novamente após uma importação direta por SQL que não passe por esse serviço.

Configuração (`config/catalog_matching.php`):

```dotenv
CATALOG_MATCH_SAFE_SCORE=80
CATALOG_MATCH_REVIEW_SCORE=40
CATALOG_MATCH_MINIMUM_MARGIN=12
CATALOG_MATCH_CANDIDATE_LIMIT=50
CATALOG_MATCH_SEARCH_TIMEOUT=3
OPENSEARCH_ENABLED=true
OPENSEARCH_URL=http://127.0.0.1:9200
OPENSEARCH_INDEX=comparacel-products
```

Use as credenciais `OPENSEARCH_USERNAME` e `OPENSEARCH_PASSWORD` existentes, quando necessárias. O endpoint exige `LARAVEL_API_TOKEN` interno; essa chave não vai para o navegador. A extensão continua usando sua própria chave e o endpoint autenticado do frontend.

## Exemplo baseado na ficha real Passione

A base possui o título `3 Corações TRES Cafeteira Espresso e Multibebida Passione Preta - 127V`, fabricante `TRES` e `Nome do modelo: Passione`.

Requisição interna de exemplo, sem alterar produto ou oferta (a decisão é auditada):

```http
POST /api/v1/internal/catalog-match
Authorization: Bearer <token interno>
Content-Type: application/json

{
  "target_product_id": "3-coracoes-tres-cafeteira-espresso-e-multibebida-passione-preta-127v",
  "capture": {
    "source": "mercadolivre",
    "external_id": "item-MLB123456789",
    "name": "Cafeteira Espresso Três Corações Passione Preto 127V",
    "brand": "3 Corações",
    "category": "cafeteiras",
    "item_condition": "new",
    "specs": [{"name": "Modelo", "value": "Passione"}]
  }
}
```

O identificador MLB acima é ilustrativo: substitua pelo anúncio coletado. A decisão esperada para uma única ficha compatível é `matched`, com fabricante, modelo, cor e voltagem como motivos. Uma ficha duplicada compatível pode tornar o resultado `pending`, corretamente.

Exemplos de validação:

- Mesmo anúncio e loja repetidos: `external_id`, mesma ficha e mesmo ID de oferta.
- Passione preta 127V com título diferente: corresponde; 220V, vermelha ou modelo Luna não são vinculados à Passione preta 127V.
- Galaxy S25 de 128 GB versus 256 GB: variante distinta.
- Refil/cápsulas/suporte versus cafeteira ou aparelho principal: não vincula.
- Atributo crítico não informado ou duas fichas igualmente plausíveis: `pending`.
- OpenSearch indisponível e sem prova local: `pending`; não cria um duplicado por falta de recuperação.

A revisão fica em **Painel → Integrações e similaridade → Ofertas pendentes de correspondência**. Confirmar um vínculo exige permissão `import.manage`, conferência explícita e ausência de divergências técnicas. Depois, repita a coleta para salvar a oferta. `POST /api/v1/internal/catalog-match-reviews` também lista a fila, autenticado pelo token interno.

As decisões registram motivos, pontos, método, desconhecidos, divergências, candidatos, limiares e score bruto do índice. O ID da decisão fica também no mapeamento de importação quando a oferta é salva.

## Testes

No projeto Laravel completo, use exclusivamente o banco de testes configurado. Os testes verificam o nome `comparacel_local_test` antes de preparar o banco:

```bash
php artisan test --compact tests/Unit/CatalogIdentityTest.php tests/Feature/CatalogMatchingTest.php
```

Neste projeto:

```bash
node --test tests/catalog-import-idempotency.test.mjs tests/admin-import.test.mjs tests/extension-import.test.mjs tests/extension-offer-verification.test.mjs tests/admin.test.mjs
```

A suíte cobre decisões reais em MySQL, manutenção da projeção, revisão, repetição de anúncios, criação concorrente, variantes, acessórios, fabricante, GTIN inválido, falha do índice e preservação de conteúdo editorial e ofertas de outras lojas. Os testes de navegador da extensão continuam em `tests/extension-discovery-smoke.mjs` e `tests/extension-condition-smoke.mjs`.

## Atualização de ofertas por marca e título

A extensão 1.9.17 envia `purpose: "offer"` e `target_product_id` ao endpoint interno. O Laravel compara diretamente com a ficha escolhida, usando marca, modelo quando disponível e título normalizado. `CATALOG_MATCH_OFFER_TITLE_THRESHOLD` configura a cobertura mínima das palavras relevantes (padrão 0.78). Campos ausentes ficam como desconhecidos e não impedem uma oferta compatível. Divergências explícitas de variante, fabricante ou acessório continuam impedindo o vínculo; BTUs são comparados numericamente, e R-32 não é modelo de fabricante. Um anúncio pertencente a outra ficha não é transferido.

O resultado registra o produto de destino, método, motivos e pontuação. A fila mostra a etapa por loja e o preço coletado. O SiteStripe é lido também em layouts sem seletor de formato do link. As tentativas com `purpose: "product"` seguem o fluxo de identificação geral descrito acima.
