# Retomada: autenticação Google sem Firebase

Retomada solicitada em 23/10/2026, após a recuperação do site e a correção do DNS. **A autenticação Google direta pelo Laravel foi publicada em produção em 23/10/2026.** Falta o usuário concluir um login Google real para confirmar sua conta, favoritos e permissões na interface.

## Publicação em produção

- Releases da ativação do login: `20261023-google-login`, sob os respectivos diretórios `/var/www/comparacel-api/releases` e `/var/www/comparacel-frontend/releases`. Posteriormente o frontend foi atualizado para `20261023-security-dependencies`, com Next.js 16.4.3; a API permanece na release de login. Ver `docs/hetzner-frontend.md`.
- Backup da base antes da migração, ambiente anterior e registros de UID em `/root/comparacel-auth-stage-20261023`, diretório privado. Nenhum segredo foi exibido nos logs ou incluído nos pacotes de código.
- Aplicada a migração `2026_10_23_213416_add_google_subject_to_users_table.php`. Validação antes/depois confirmou três usuários e os mesmos identificadores públicos. Importação dos três vínculos Google aprovada com `--require-complete`; nenhum vínculo por coincidência de e-mail.
- Configurado um cliente OAuth Web exclusivo para login com o JSON fornecido pelo usuário e callback `https://comparacel.com.br/api/auth/google/callback`. As três variáveis `GOOGLE_LOGIN_*` estão no ambiente protegido da API. A integração e as credenciais do Search Console foram preservadas.
- Configuração Google conferida com troca de código deliberadamente inválido, rejeitado como `invalid_grant`. Na prévia foram validados callback, state, PKCE S256, cookie Secure/HttpOnly/SameSite=Lax, rejeição de state forjado e origem estrangeira.
- No domínio público, home 200, início do OAuth 307 para Google e painel sem sessão 401. A prévia interna `comparacel-auth-preview.service` foi encerrada após a troca. A limpeza periódica de cache continua usando o symlink `current`.
- Validação publicada: `node scripts/check-blog-production.mjs` aprovado em desktop e celular, incluindo catálogo, produto, comparação, blog, artigo, marca e proteções administrativas. Clique real no botão de login abriu `https://accounts.google.com/v3/signin/identifier`, com título “Sign in - Google Accounts” e formulário de e-mail/telefone para continuar em `comparacel.com.br`. Nenhuma credencial de usuário foi preenchida; conclusão do login e conferência dos dados privados dependem do usuário.
- Reversão disponível: frontend `/var/www/comparacel-frontend/releases/20261023-hetzner-origin`; API `/var/www/comparacel-api/releases/20261015T015333Z`. Reapontar primeiro o frontend e depois a API, reiniciar o frontend e recarregar PHP-FPM. A coluna nova é compatível com a API antiga; não apagar dados ou vínculos para reverter código.

## Estado da implementação

- Backend local atualizado em `/home/neviton/code/backcomparacel`, com Laravel Socialite **5.31.0**, preservando as versões das outras dependências. Cópia de trabalho também disponível em `/tmp/comparacel-auth-backend`. Backup dos arquivos anteriores em `/tmp/comparacel-auth-source-before-20261023.tar.gz`. Nenhum `.env` existente foi sobrescrito.
- Novos `GoogleOAuthController`, `GoogleAccountLinker`, `UserIdentity` e `InternalAuthController`; OAuth com state, PKCE, prazo de dez minutos e rotação de sessão. O callback rejeita repetição, contas desativadas e vínculo apenas por e-mail.
- Migração `2026_10_23_213416_add_google_subject_to_users_table.php`: adiciona `users.google_subject`, único e opcional. O identificador público `firebase_uid` continua estável, incluindo favoritos, reações, permissões e chaves da extensão. Aplicada em produção.
- Comando `php artisan auth:link-google-identities --file=/caminho/privado.json --require-complete`: valida os vínculos importados e um export privado do Firebase Admin, sem gravar por padrão. Acrescentar `--apply` somente na etapa de migração. Recusa conflitos e cobertura incompleta; preserva bloqueios e migra as custom claims verificadas. Não aceitar um arquivo de identidade fornecido por um cliente não confiável.
- Há três usuários em produção, dois no arquivo de importação inicial. Uma consulta Firebase Admin confirmou os vínculos Google das três contas. `node scripts/export-google-identities.mjs /caminho/novo-e-privado.json` gera um export modo `0600`, sem e-mails ou tokens. Refazer perto da ativação para incluir mudanças recentes. O export inicial em `/tmp/comparacel-google-identities-20261023.json` precede a inclusão de `disabled` e `customClaims`; preferir gerar um novo arquivo com o script atual.
- Frontend: login via popup em `/api/auth/google`, callback `/api/auth/google/callback`, estado em `/api/auth/session`, logout por DELETE. `AuthProvider`, painel, dados privados e reações usam cookies de sessão Laravel. Diretório administrativo, chaves da extensão e callback do Search Console consultam usuários Laravel. Sessões são verificadas novamente no backend; a identidade não é aceita do navegador.
- O aplicativo e `/entrar-app` continuam no fluxo Firebase anterior. A compatibilidade de Bearer com validação de revogação foi mantida. **Não apagar o projeto Firebase**. A migração do aplicativo/Firestore continua fora desta implementação; contas novas criadas diretamente no site não são automaticamente novas contas Firebase do app.
- Validação: build Next.js de produção aprovado e 37 arquivos de testes Node aprovados. Backend: suíte completa com 32 testes/188 assertions aprovada antes das últimas verificações de compatibilidade; testes finais de OAuth e legado com 14 testes/90 assertions aprovados. Banco isolado `comparacel_local_test` em MySQL temporário de `/tmp`; nenhum teste executado contra produção. Pint aplicado aos arquivos PHP alterados.
- Chrome: teste de popup com conta simulada, restauração da sessão e logout aprovado; também passaram bloqueio de visitante, edição de preço/ficha e criação de rascunho no desktop/celular, extensão, hidratação e filtros de preço. Os seletores antigos do editor foram ajustados aos controles internos do Material UI. Login Google real ainda depende da configuração do callback e do teste interativo com o usuário.

## Configuração do Google concluída

O usuário criou um cliente OAuth **Web** exclusivo para login no Google Cloud, com o callback autorizado:

`https://comparacel.com.br/api/auth/google/callback`

Variáveis novas do backend: `GOOGLE_LOGIN_CLIENT_ID`, `GOOGLE_LOGIN_CLIENT_SECRET` e `GOOGLE_LOGIN_REDIRECT_URI`. Configuradas a partir do novo JSON OAuth ignorado pelo Git, com permissão local `0600`, sem substituir as credenciais do Search Console. O JSON do cliente anterior continua distinto. Não imprimir segredos nem pedir para colá-los no chat.

Backup, releases e publicação concluídos conforme acima. Próxima verificação: concluir o login Google interativo com o usuário, incluindo favoritos, permissões e logout. A migração do aplicativo continua separada; preservar Firebase para o fluxo legado.

As seções abaixo registram o contexto e a inspeção anteriores à implementação.

## Decisão aprovada

Remover a dependência do Firebase Authentication e manter o botão **Entrar com Google**, usando **Laravel Socialite + sessões Laravel + MySQL na Hetzner**. O usuário perguntou sobre Auth.js; após comparar com a estrutura existente, aprovou a recomendação de centralizar a autenticação no Laravel.

O fluxo atual é Google → Firebase → Laravel. O desejado é Google → Laravel. Preservar contas, favoritos, reações, permissões administrativas e os vínculos das identidades existentes. Não vincular contas apenas por coincidência de e-mail sem comprovar a identidade Google.

## O que foi feito nesta etapa

- Inspeção dos fluxos de autenticação do frontend e do backend.
- Leitura de `/home/neviton/code/backcomparacel/AGENTS.md` e consulta à documentação oficial do Laravel Socialite 13.x e do Auth.js.
- Criada uma cópia de trabalho do backend em `/tmp/comparacel-auth-backend`, pois o projeto original está fora das raízes graváveis da sessão.
- **Nenhum código de autenticação foi alterado nesta etapa, nenhuma dependência Socialite foi instalada, nenhuma migração de identidade foi aplicada e nenhum deploy de autenticação foi realizado.** A cópia temporária é apenas uma preparação e pode desaparecer; conferir o backend original antes de usá-la.

O usuário interrompeu para perguntar sobre uma tela da Vercel com “implantação pausada”. Foram confirmados os dois domínios no IP novo via resolvers 1.1.1.1 e 8.8.8.8, e HTTP 200 pelo Nginx tanto na home como em `/liquidificador`, inclusive diretamente na Hetzner. A tela recebida vinha da origem antiga; foi explicado o possível cache DNS do navegador/rede. O usuário depois pediu para salvar a autenticação para amanhã.

## Ambiente e cuidados

- Frontend: `/home/neviton/code/comparacelnew`, Next.js 16.3.8. Há muitas alterações locais anteriores, não commitadas. Não desfazer ou sobrescrever trabalho existente.
- Backend: `/home/neviton/code/backcomparacel`. Esse diretório **não é um repositório Git**, segundo a checagem realizada. Não contar com Git para reversão do backend.
- Backend fora da raiz gravável: preparar alterações em diretório permitido e solicitar a autorização de filesystem necessária para transferi-las ao original; não contornar as permissões.
- Dependências locais verificadas: Laravel **13.36.0**, PHP 8.5, `firebase/php-jwt` **7.2.1**; Socialite ainda ausente.
- Servidor: `89.167.61.211`, SSH `root`, chave `~/.ssh/hetzner_comparacel`.
- Frontend já migrado para Hetzner. Ver `docs/hetzner-frontend.md` para serviços, DNS, ambiente protegido, HTTPS e reversão.
- Nunca imprimir credenciais, cookies, tokens ou conteúdos de `.env`.
- Ler as instruções do backend novamente ao retomar; procurar regras `.ai/rules` se existirem. A skill `testing-best-practices` citada pelo AGENTS do backend não foi encontrada na busca local feita nesta sessão.
- Antes de escrever código Next.js, ler o guia pertinente em `node_modules/next/dist/docs/`, conforme o AGENTS do frontend.

## Identidades e preservação dos dados

O backend possui `users.firebase_uid`; esse UID é usado como identificador público e nos vínculos importados. A importação também preservou os registros originais do Firebase em **`firebase_accounts`**, campos `uid` e `payload`. O arquivo `app/Support/FirebaseMigration/FirebaseImporter.php` mostra essa persistência.

Primeiro passo recomendado: conferir, sem expor dados pessoais, se os payloads importados contêm o identificador Google em `providerData` e se cobrem todos os usuários atuais. Contas criadas depois da importação podem não estar nesse arquivo de identidades. Será necessário obter o vínculo comprovado para elas antes de retirar o Firebase.

Não assumir que o UID Firebase é igual ao `sub` Google. Preservar o identificador de aplicação existente e adicionar o vínculo Google de forma explícita e única. Verificar também `disabled`, privilégios migrados e permissões em `adminUserAccess`.

## Arquivos relevantes

### Backend Laravel

- `routes/web.php`: GET `/auth/session`, POST `/auth/google`, DELETE `/auth/session`.
- `app/Http/Controllers/GoogleSessionController.php`: login atual por token Firebase, criação de usuário, sessão e perfil. Rejeita associação só por e-mail e contas desativadas.
- `app/Support/Auth/GoogleIdentityVerifier.php`: valida atualmente emissor e audiência Firebase, provedor Google e e-mail verificado.
- `app/Models/User.php`, `config/auth.php`, `config/services.php`.
- `database/migrations/2026_10_14_234233_create_firebase_migration_tables.php`.
- `app/Support/FirebaseMigration/FirebaseImporter.php`.
- `tests/Feature/GoogleSessionTest.php`: testes existentes com identidade Firebase. Usa `RefreshDatabase` e exige banco **comparacel_local_test**. Não rodar testes destrutivos contra produção.

### Frontend Next.js

- `app/components/auth-provider.tsx`: popup Google via Firebase e sincronização posterior com Laravel.
- `lib/laravel-auth-client.ts`, `lib/laravel-auth.ts`, `app/api/auth/session/route.ts`: ponte para cookies e CSRF do Laravel.
- `lib/admin-api.ts`, `lib/admin-model.ts`: verificação de tokens Firebase e permissões.
- `lib/admin-users.ts`: lista usuários e consulta contas no Firebase; precisa migrar para a base Laravel.
- `app/components/admin-client.ts` e diversos componentes administrativos: tipagem `User` do Firebase e `getIdToken()`.
- `lib/laravel-client-data.ts`, `app/api/data/route.ts`: dados já vão para Laravel, mas autenticação ainda usa token Firebase.
- `app/components/reaction-provider.tsx`, `app/api/reactions/route.ts`: autenticação de reações.
- `app/api/admin/seo/oauth/callback/route.ts`: consulta usuário Firebase ao concluir a autorização do Search Console. Preservar essa integração.
- `lib/firebase/admin.ts`: dados e arquivos já usam adaptadores Laravel; autenticação ainda inicializa Firebase Admin.
- `lib/firebase/client.ts`, `app/components/catalog-provider.tsx`: também há inicialização opcional de Firebase Analytics; distinguir da autenticação.
- Há tipos e utilitários locais `Timestamp`/`Firestore` importados do SDK Firebase Admin. Remover a autenticação não elimina automaticamente todos esses imports; planejar a substituição sem quebrar o adaptador de dados.

### Aplicativo e extensão

- `app/api/mobile-auth/route.ts` e `app/entrar-app/mobile-login.tsx`: fluxo de código temporário que entrega atualmente uma credencial Google para o app autenticar com Firebase.
- `/home/neviton/code/appcomparacel` também usa Firebase Auth **e Firestore diretamente**. Arquivos inspecionados por busca: `src/providers/auth.tsx`, `src/lib/auth-client.ts`, `src/lib/auth-client.web.ts`, `src/lib/browser-google-login.ts`, `src/lib/firebase.ts`, além de providers e telas que importam Firestore.
- Portanto, **não desativar ou apagar o projeto Firebase** sem tratar a compatibilidade do aplicativo. Verificar o escopo com o usuário se a troca exigir atualização/distribuição de uma nova versão do app; não declarar a migração total concluída mantendo dependências externas não tratadas.
- Conferir o fluxo de autenticação da extensão antes de trocar os tokens usados pelas APIs.

## Próximos passos

1. Retomar a inspeção da release de produção da API e dos vínculos Google existentes. Uma consulta SSH de `readlink`, diretórios e `php artisan migrate:status` foi iniciada, mas o resultado não foi consolidado antes da interrupção; repetir se necessário.
2. Projetar uma única autoridade de sessão no Laravel e a validação dessas sessões nas rotas Next, mantendo origem, CSRF, expiração, bloqueio de contas e revogação.
3. Adicionar Socialite e configurar um cliente OAuth Google próprio para login, com callback correto. Conferir se há credenciais apropriadas disponíveis sem reutilizar indevidamente o cliente do Search Console. Se faltar configuração no Google Cloud, preparar tudo que for possível e pedir somente a informação/ação indispensável.
4. Criar a migração e a importação segura dos vínculos de identidade. Testar preservação de UID, bloqueio de colisões, contas desativadas e permissões.
5. Substituir o Firebase Auth no navegador e no backend Next, incluindo administração, dados privados, reações e callback do Search Console. Tratar app e extensão explicitamente.
6. Validar localmente com provedores simulados, testes de segurança e fluxos de sessão. Fazer build e testes adequados antes de qualquer deploy. Não gerar conteúdo pago nem alterar ofertas reais para testar.
7. Publicar com reversão preparada, testar login Google real com o usuário quando necessário e somente então retirar as credenciais e dependências de autenticação Firebase que deixarem de ser utilizadas.

## Frase para retomar

“Vamos continuar a migração da autenticação Google do Firebase para Laravel Socialite. Leia docs/retomada-autenticacao-google.md e retome de onde paramos.”
