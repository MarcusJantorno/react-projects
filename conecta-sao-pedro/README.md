# Conecta São Pedro

Aplicativo comunitário da Grande São Pedro (Vitória - ES): os comércios publicam novidades em um feed no estilo Instagram, os supermercados soltam as ofertas do dia, e os moradores encontram tudo em um mapa da região, pegam cupons e usam o mural do bairro.

A navegação segue o instaComex (barra flutuante com cinco abas, entrada como visitante, instalável na tela inicial do celular). As cores são próprias: tema claro, azul-marinho como cor principal e laranja nos preços e destaques. Todas ficam no começo de `web/src/styles/base.css`.

> "Conecta São Pedro" é um nome provisório. Para trocar: `server/src/config.js` (`APP.name`), `web/index.html` (título), `web/vite.config.js` (nome do aplicativo instalado) e o logo em `web/public/`.

## O que o aplicativo faz

**Para o morador (grátis, sem precisar de conta para ver)**

- **Feed** com as publicações dos comércios: curtir, comentar, salvar, compartilhar; abas Recentes, Em alta, Seguindo e Salvos.
- **Stories de 24 horas** no topo do feed, em tela cheia.
- **Catálogo das lojas com pedido pelo aplicativo** (ou pelo WhatsApp): o morador escolhe os itens, fecha o pedido e acompanha cada etapa.
- **Busca geral**: uma caixa só para achar comércio, produto, oferta, publicação ou aviso.
- **Ofertas do dia** dos mercados, com **comparador de preços** (busque "arroz" e veja do mais barato ao mais caro) e **lista de compras** que dá para mandar pelo WhatsApp.
- **Mapa do comércio** com todos os pontos da região, filtros por bairro e categoria, "aberto agora", rota e botão de WhatsApp.
- **Cupons de desconto**: o morador pega o cupom e mostra um código no balcão.
- **Mural do bairro**: avisos, eventos, vagas, achados e perdidos e doações.
- Avaliações com estrelas, seguir comércios, notificações e telefones úteis.

**Para o comerciante: painel de controle da loja**

- **Pedidos pelo aplicativo**: o cliente fecha o pedido no catálogo (retirada ou entrega, forma de pagamento, observação) e a loja conduz pela fila de pedidos: aceitar, preparar, enviar ou liberar para retirada, concluir ou recusar. O cliente é avisado a cada etapa e acompanha em "Meus pedidos".
- **Vendas**: faturamento de hoje, 7 e 30 dias, valor médio por pedido, gráfico diário e os itens mais vendidos.
- **Configurações de venda**: ligar ou desligar os pedidos, taxa de entrega e chave Pix da loja.
- No computador o painel tem menu lateral (Vender, Anunciar, Minha loja); no celular, uma faixa de atalhos.

- Cadastro gratuito: o comércio já aparece no mapa e na busca.
- **Plano mensal para publicar** quantas vezes quiser (regra central do aplicativo: sem plano ativo, o servidor recusa a publicação).
- **Plano Supermercado**: envio das ofertas do dia em lote, presença no comparador e aviso aos seguidores.
- **Anúncios pagos por veiculação** (3, 7, 15 ou 30 dias), sem exigir plano, com contagem de visualizações e cliques.
- **Stories** (foto com legenda que fica 24 horas no ar) e **catálogo** de produtos, pratos ou serviços com preço.
- **QR Code do perfil** para imprimir e colocar no balcão.
- Cupons com baixa no balcão, estatísticas de visitas, cliques no WhatsApp e pedidos, edição do perfil com pino no mapa.

**Para quem administra**

- Aprovar comércios indicados por moradores e pedidos de "este comércio é meu".
- Fila de denúncias, suspensão de perfis e selo de verificado.
- Receita, assinantes e pagamentos; **preços dos planos e dos anúncios editáveis pelo painel**.
- Liberar plano manualmente (pagamento em dinheiro ou cortesia) e definir dias de teste grátis.
- **Usuários**: bloquear conta, tornar administrador e gerar senha provisória para quem esqueceu a senha.
- **Assinaturas** a vencer e vencidas, com atalho para chamar o comerciante no WhatsApp.
- **Comunicados** (notificação para todos, só comerciantes ou só assinantes) e **aviso oficial** fixado no topo do mural.
- Moderação de anúncios, gráficos de receita e de cadastros, e planilhas (CSV) de comércios, pagamentos e usuários.
- **Importar comércios**: a base aberta com os comércios reais da região entra com um clique, e uma planilha (CSV) cadastra de uma vez o que faltar.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
cd conecta-sao-pedro
npm install
npm run seed     # cria comércios, publicações e ofertas de exemplo (tudo fictício)
npm run dev      # API em http://localhost:3333 e aplicativo em http://localhost:5173
```

Contas de exemplo (senha `conecta123` em todas):

| Conta | O que mostra |
|---|---|
| `admin@example.com` | painel da administração |
| `mercado@example.com` | Supermercado Maré Alta, com Plano Supermercado |
| `padaria@example.com` | Padaria Pão da Ilha, com Plano Comércio |
| `moda@example.com` | comércio sem plano (veja o bloqueio ao publicar) |
| `morador@example.com` | moradora |

Para apagar tudo e recriar os dados de exemplo: `npm run seed -- --reset`.

## Comércios reais da região

O aplicativo já vem com uma base de **264 comércios reais** dos 10 bairros da Grande São Pedro (nome, categoria, bairro, endereço, telefone e ponto no mapa), montada a partir de bases abertas: [Overture Maps](https://overturemaps.org) e [OpenStreetMap](https://www.openstreetmap.org/copyright).

```bash
npm run import                          # traz a base para o aplicativo
npm run import -- --conferir            # só mostra o que entraria
npm run import -- --arquivo lista.csv   # importa uma planilha sua
```

O mesmo pode ser feito sem terminal, em **Administração > Importar**:

- **Comércios reais da região**: um botão importa a base. Pode repetir quando quiser, nada duplica.
- **Planilha de comércios**: baixe o modelo, preencha uma linha por comércio (só nome e bairro são obrigatórios), envie o CSV. O aplicativo confere antes de gravar e aponta a linha de cada erro.

Os comércios importados entram no mapa e na busca **sem dono**. O responsável toca em "Este comércio é seu?" no perfil, a administração aprova em "Pedidos de posse" e ele passa a editar os dados, assinar o plano e publicar.

Nenhuma base aberta tem todos os comércios: entra o que já foi mapeado por alguém, e ficam de fora igrejas, escolas, postos públicos e pontos com pouca confirmação de que ainda existem. O que faltar entra pela planilha, pelo cadastro do próprio dono ou pela indicação dos moradores. A origem dos dados, os critérios e o passo a passo para atualizar a base estão em [`server/import/LEIA-ME.md`](server/import/LEIA-ME.md).

Ao colocar o aplicativo no ar, **não rode `npm run seed`** (os dados de exemplo são fictícios): rode só `npm run import`.

## Planos e preços

Os valores iniciais são um ponto de partida e mudam em **Administração > Preços**, sem mexer no código:

| Item | Valor inicial |
|---|---|
| Plano Comércio | R$ 39,90 / mês |
| Plano Supermercado | R$ 149,90 / mês |
| Anúncio de 3 / 7 / 15 / 30 dias | R$ 14,90 / 29,90 / 49,90 / 89,90 |

Cada pagamento libera 30 dias. Renovar o mesmo plano soma os dias ao período atual; trocar de plano recomeça a contagem. O aplicativo avisa o comerciante 5 dias antes do vencimento e no dia em que vence. O teste grátis para comércios novos vem desligado (0 dias).

## Pagamentos (Mercado Pago e Pix)

**Modo simulado (padrão).** Sem credenciais, nenhum valor é cobrado: a tela de pagamento mostra um QR Code de teste e o botão "Simular pagamento aprovado". Serve para desenvolver e demonstrar.

**Mercado Pago de verdade.** Copie `server/.env.example` para `server/.env` e preencha:

1. `MP_ACCESS_TOKEN`: em Mercado Pago Developers > Suas integrações > Credenciais. Comece pelas credenciais de teste.
2. `PUBLIC_URL`: o endereço `https://` do aplicativo no ar.
3. No painel do Mercado Pago, em Webhooks, cadastre `https://SEU-DOMINIO/api/webhooks/mercadopago` com o evento **Pagamentos** e copie a assinatura secreta para `MP_WEBHOOK_SECRET`.

Com isso o comerciante paga por **Pix** (QR Code e copia e cola dentro do aplicativo, liberação automática) ou por **cartão/boleto** na página do Mercado Pago (Checkout Pro).

Como a confirmação funciona:

- O servidor nunca confia no aviso recebido: ele busca o pagamento na API do Mercado Pago, confere o valor e só então libera o plano ou o anúncio, uma única vez.
- Se o webhook não chegar (por exemplo em `localhost`), a própria tela de pagamento consulta o status a cada 4 segundos.

**O que ainda precisa ser validado por você:** a integração foi testada contra respostas imitadas da API (formato das chamadas, assinatura do webhook, valor divergente, erros), mas **não contra o Mercado Pago real**, porque isso exige as suas credenciais. Faça um pagamento de teste com usuários de teste antes de divulgar. Dois pontos a conferir nessa hora: a regra de assinatura do webhook foi implementada conforme o padrão conhecido da plataforma (a página de documentação consultada não trazia a fórmula); e a documentação atual do Pix já apresenta também a API de Orders (`/v1/orders`), enquanto este projeto usa a API de Payments (`/v1/payments`). Toda a integração está em um arquivo só, `server/src/payments/mercadopago.js`, para facilitar qualquer ajuste.

## Colocar no ar com Coolify

O projeto já vem com `Dockerfile` e `docker-compose.yaml` prontos para o [Coolify](https://coolify.io). Um contêiner só entrega o aplicativo dos moradores, o painel das lojas (`/painel`) e a administração (`/admin`).

1. **DNS**: no seu provedor de domínio, crie um registro `A` apontando para o IP da VPS. Ex.: `app.seudominio.com.br`. Se quiser os atalhos, crie também `painel.` e `admin.`.
2. **Novo recurso**: no Coolify, abra o projeto, **+ New** > **Public Repository** e informe o endereço do repositório e o branch.
3. **Build**: escolha **Docker Compose**. Em **Base Directory** coloque `/conecta-sao-pedro` e em **Docker Compose Location**, `/docker-compose.yaml`.
4. **Domínio**: no serviço `app`, informe o endereço com a porta interna no fim: `https://app.seudominio.com.br:3333`. Para os atalhos, acrescente separados por vírgula: `https://painel.seudominio.com.br:3333,https://admin.seudominio.com.br:3333`.
5. **Variáveis** (tela Environment Variables, já aparecem listadas):

   | Variável | O que colocar |
   |---|---|
   | `PUBLIC_URL` | o endereço do aplicativo, igual ao do domínio, sem a porta: `https://app.seudominio.com.br` |
   | `ADMIN_EMAIL` e `ADMIN_PASSWORD` | a conta de administrador (senha com 8 ou mais caracteres) |
   | `PANEL_HOST` e `ADMIN_HOST` | opcionais: `painel.seudominio.com.br` e `admin.seudominio.com.br` |
   | `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` | opcionais: credenciais do Mercado Pago (veja abaixo) |

   O segredo dos logins (`JWT_SECRET`) o Coolify gera sozinho.
6. **Deploy**. Na primeira subida o aplicativo cria a conta de administrador e cadastra os comércios reais da região. O Coolify emite o certificado `https` sozinho.

Depois de no ar:

- **Aplicativo**: `https://app.seudominio.com.br`
- **Painel das lojas**: `https://app.seudominio.com.br/painel` (ou o atalho `painel.seudominio.com.br`)
- **Administração**: `https://app.seudominio.com.br/admin` (ou o atalho `admin.seudominio.com.br`)

Os atalhos só redirecionam para o endereço principal: o aplicativo vive em um endereço só, então o login e a instalação no celular valem para tudo.

**Dados**: o banco e as fotos ficam no volume `conecta-data` (pasta `/data` do contêiner), que o Coolify mantém entre as publicações. Faça cópia dele: é tudo o que o aplicativo guarda. Apagar o recurso no Coolify com a opção de apagar volumes apaga os dados.

**Pagamentos**: sem `MP_ACCESS_TOKEN`, o aplicativo sobe **sem cobrança on-line**: o comerciante vê o aviso para combinar com a administração e você libera o plano em Administração > Comércios > "Liberar plano". Ao preencher `MP_ACCESS_TOKEN` e publicar de novo, o Pix e o cartão passam a valer; cadastre no Mercado Pago o webhook `https://app.seudominio.com.br/api/webhooks/mercadopago`. Antes de cobrar de verdade, teste com as credenciais de teste.

Os nomes das telas podem mudar um pouco conforme a versão do Coolify.

### Sem Coolify

```bash
npm install
npm run build                      # gera o aplicativo web em web/dist
NODE_ENV=production npm start      # um processo só serve a API e o aplicativo
```

Em produção o servidor só sobe com `JWT_SECRET` (24+ caracteres) e `PUBLIC_URL` definidos. Defina também `ADMIN_EMAIL` e `ADMIN_PASSWORD` para criar a conta de administrador. As demais variáveis estão explicadas em `server/.env.example`.

O banco é um arquivo SQLite (`server/data/`) e as fotos ficam em `server/uploads/`: use um servidor com **disco persistente** e faça cópia dessas duas pastas. O endereço precisa ser `https://` para o aplicativo ser instalável e para o Mercado Pago aceitar o webhook.

## Testes

```bash
npm test
```

São 40 testes de API com banco em memória: plano obrigatório para publicar, Pix simulado, renovação e vencimento, ofertas e comparador, anúncios, cupons, mural e denúncias, indicação e posse de comércio, upload de imagens, a integração com o Mercado Pago, stories, catálogo, busca, as ferramentas da administração, os pedidos pelo aplicativo, o relatório de vendas, a importação de comércios (base aberta e planilha) e a publicação (verificação de saúde, modo sem gateway e atalhos de endereço).

## Estrutura

```
conecta-sao-pedro/
├── Dockerfile               imagem única com a API e o aplicativo
├── docker-compose.yaml      publicação no Coolify
├── server/                  API (Node + Express + SQLite)
│   ├── src/config.js        bairros, categorias, planos e limites
│   ├── src/db.js            tabelas do banco
│   ├── src/payments/        Mercado Pago, modo simulado e a liberação do que foi pago
│   ├── src/importer/        importação de comércios (bases abertas e planilha)
│   ├── import/              base de comércios reais e contorno dos bairros
│   ├── src/routes/          uma rota por assunto (feed, ofertas, anúncios, cupons...)
│   ├── src/seed.js          dados de exemplo
│   └── test/                testes da API
└── web/                     aplicativo (React + Vite, PWA)
    ├── src/pages/           telas (início, feed, ofertas, mapa, mural, painel, admin)
    ├── src/components/      cartões, mapa, pagamento, formulários
    ├── src/lib/             chamadas à API, sessão e formatação
    └── src/styles/          tema e layout
```

## O que ficou de fora desta versão

- **Recuperar senha por e-mail** (precisa de um serviço de envio de e-mails). Por enquanto a administração gera uma senha provisória em Administração > Usuários.
- **Pagamento do pedido dentro do aplicativo**: o pedido é registrado e acompanhado no aplicativo, mas o pagamento é feito direto com a loja (Pix dela, dinheiro ou cartão na entrega). Receber o dinheiro pelo aplicativo e repassar às lojas exige uma conta de marketplace no gateway e é um passo à parte.
- **Cobrança recorrente automática** no cartão ou Pix Automático: hoje a renovação é manual, com aviso.
- **Notificações push** no celular: por enquanto os avisos aparecem dentro do aplicativo.
- **Termos de uso e política de privacidade** (LGPD), necessários antes de abrir ao público.
- **Loja de aplicativos**: o aplicativo é instalável pelo navegador (PWA); publicar na Play Store ou App Store é um passo à parte.
- **Mapa em grande escala**: os mapas vêm do OpenStreetMap, gratuito para uso moderado. Se o uso crescer, vale contratar um provedor de mapas.
