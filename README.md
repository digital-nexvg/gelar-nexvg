# NEXVG HUB | Plataforma de Gestão Empresarial

Plataforma SaaS de gestão financeira e operacional desenvolvida pela **NEXVG Digital Solutions**, com interfaces por segmento para empresas de climatização e refrigeração, lojas automotivas e clínicas de estética.

## Sobre o projeto

O NEXVG HUB tem como objetivo centralizar e organizar processos financeiros e operacionais de empresas de climatização e refrigeração, lojas automotivas e clínicas de estética. A plataforma segue o modelo SaaS multiempresa (multi-tenant), com separação entre os dados, usuários e informações de cada empresa. O segmento escolhido no cadastro administrativo personaliza a interface sem duplicar o backend.

A NEXVG contará com um ambiente administrativo central para gerenciar empresas, acessos e configurações da plataforma, separado da área utilizada pelas empresas clientes.

## Objetivos

- Simplificar a gestão financeira das empresas.
- Organizar processos operacionais.
- Controlar serviços e ordens de serviço.
- Facilitar o acompanhamento de receitas, despesas, custos de materiais e lucro líquido mensal.
- Melhorar a gestão de funcionários e equipes.
- Fornecer informações para tomada de decisões.

## Tecnologias

### Frontend

- React
- Vite
- TypeScript
- React Router

### Backend local

- Node.js e Express
- TypeScript
- Autenticação independente para administrador e empresas
- Senhas protegidas com bcrypt
- Tokens de sessão em cookies HttpOnly
- PostgreSQL com um banco central e um banco de operações por empresa
- Persistência JSON disponível apenas como armazenamento local de desenvolvimento

### Ferramentas

- Git e GitHub
- Visual Studio Code
- npm

## Módulos planejados

1. Dashboard
2. Gestão financeira
3. Gestão operacional
4. Gestão de clientes
5. Gestão de ordens de serviço
6. Gestão de funcionários
7. Gestão de equipamentos
8. Controle de estoque
9. Relatórios e indicadores
10. Administração da plataforma NEXVG

## Estrutura atual

O diretório `frontend` contém as telas de entrada, a área administrativa e os módulos do portal da empresa. Os formulários e listas do portal estão conectados à API local para clientes, lançamentos financeiros, ordens de serviço, agendamentos e estoque.

O diretório `backend` contém a API de autenticação, administração e operações empresariais. Em desenvolvimento sem configuração de banco, os dados continuam no arquivo JSON local. Ao configurar PostgreSQL, a API usa um banco central para administradores, empresas, usuários, sessões e o vínculo de cada empresa com seu banco exclusivo; cada empresa recebe um banco PostgreSQL separado para clientes, financeiro, ordens, agenda e estoque. Todos podem residir no mesmo servidor/cluster PostgreSQL, mas as tabelas operacionais ficam fisicamente separadas por banco.

O roteamento dos dados operacionais usa o `companyId` da sessão validada no backend e o banco associado à empresa no banco central. O frontend não escolhe nem informa o banco de destino.

### API disponível (`/api/v1`)

- **Administrador:** login, renovação e encerramento de sessão; consulta da sessão; listagem, cadastro e exclusão permanente de empresas; consulta de usuários; criação de acessos adicionais; bloqueio e desbloqueio de empresas/usuários; redefinição de senha provisória. A exclusão permanente remove os usuários, sessões e o banco operacional da empresa.
- **Cliente:** login, renovação e encerramento de sessão; consulta da sessão e do perfil; troca obrigatória da senha provisória no primeiro acesso; dashboard com lucro líquido; cadastro e listagem de clientes, lançamentos financeiros, ordens de serviço, agendamentos e itens de estoque com custo unitário; consumo opcional de materiais por OS com baixa automática; atualização de status financeiro/OS; registro e consulta de movimentações de estoque.
- **Recuperação de senha do cliente:** solicitação pelo e-mail cadastrado e redefinição por link de uso único, válido por 30 minutos.

Para habilitar o envio dos links, configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (domínio verificado no Resend) e `APP_BASE_URL` com a URL pública do frontend no serviço do backend. Sem essas configurações, o endpoint de solicitação informa que a recuperação está temporariamente indisponível.

As rotas empresariais usam a empresa vinculada à sessão validada no backend. Os registros são isolados por empresa. No cadastro de cliente, somente o nome é obrigatório; e-mail, telefone, documento e endereço são opcionais. Para o segmento automotivo, também é possível registrar placa, marca, modelo, ano e cor do veículo. A interface de estética adapta cadastros e linguagem para clientes, procedimentos, agenda e produtos/insumos. Receitas, ordens e agendamentos precisam ser associados a um cliente cadastrado; o estoque inicial cria uma movimentação de entrada, e o backend impede saídas maiores que o saldo disponível.

No financeiro, o filtro de mês consulta os lançamentos pelo vencimento, incluindo os pendentes, e mostra receitas, despesas, saldo projetado, custos de materiais e lucro líquido. O histórico é calculado a partir dos dados armazenados e reflete alterações posteriores; não é um fechamento mensal imutável.

Para empresas de climatização e refrigeração, o módulo **Equipe** permite cadastrar funcionários, definir suas permissões e consultar o código da empresa. O administrador empresarial pode atribuir um ou mais funcionários ao criar a ordem ou posteriormente no detalhe, onde também acompanha o histórico. Funcionários acessam `/equipe/login` com o código, usuário e senha cadastrados; por padrão, veem apenas ordens atribuídas. As permissões de visualizar todas as ordens, alterar status e registrar observações são individuais. O bloqueio e a redefinição de senha encerram as sessões do funcionário; não há troca obrigatória da senha inicial.

No portal da equipe, as ordens estão divididas entre pendentes e histórico, que inclui as concluídas e canceladas. A busca filtra as duas seções por número, cliente e outros dados da ordem; o cabeçalho também permite atualizar os atendimentos e sair pelo menu do funcionário. Ao abrir uma OS, a equipe consulta os dados do cliente, abertura, previsão e horários de início e encerramento registrados, com os respectivos responsáveis; o histórico fica recolhido. Em uma tela separada, **Registrar atendimento** mostra a descrição, fotos e técnicos atribuídos.

Funcionários podem ativar notificações push no menu do perfil do Portal da Equipe. Uma nova OS ou atribuição posterior notifica somente os funcionários atribuídos que ativaram notificações. O backend precisa de `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`; gere um par com `npx web-push generate-vapid-keys` dentro de `backend` e configure as variáveis no ambiente de deploy, sem versionar a chave privada. O portal precisa estar em HTTPS; no iPhone com iOS 16.4 ou posterior, instale-o pela opção **Adicionar à Tela de Início**, abra-o pelo ícone instalado e ative as notificações para receber avisos em segundo plano. No Android, permita notificações no navegador e nas configurações do aparelho. Se a ativação indicar que o servidor não está configurado, confirme as três variáveis no serviço do backend e reinicie-o; consulte os logs do backend para falhas de envio.

Na listagem de ordens da climatização, a visão principal mantém as concluídas apenas no dia da conclusão, conforme o horário local do navegador. Para consultar conclusões anteriores ou ordens antigas sem data de conclusão registrada, selecione o status **Concluída**. Os filtros de cliente e período continuam aplicáveis; o período usa a data prevista da OS.

Nos detalhes da OS, **Exportar PDF** busca os dados atuais da ordem e gera o arquivo no navegador, com paginação e seções para cliente, atendimento, histórico, responsáveis, materiais e lançamentos vinculados. Quando registrados, o relatório também inclui fotos e assinaturas dos encerramentos. Campos e seções sem dados são omitidos; os dados financeiros e o histórico são acessíveis apenas na área autenticada da empresa.

Na Operação de Campo de climatização, os horários registrados de início e encerramento também aparecem automaticamente na ficha da OS, com quem realizou cada alteração. A ficha atualiza os dados ao ser aberta; registros antigos sem esses eventos são identificados como não registrados.

Na OS em andamento, funcionários com permissão para registrar observações podem salvar e editar o atendimento, informando a descrição obrigatória e anexando até cinco fotos JPEG, PNG ou WebP de até 5 MB cada. O menu **Salvar atendimento** permite salvar sem encerrar ou, para quem também pode alterar status, iniciar o encerramento. Com essa permissão, também é possível cancelar a OS em andamento mediante confirmação: ela vai para o histórico, mantendo os dados já salvos e descartando alterações não salvas. Para encerrar pelo portal da equipe, é obrigatória a assinatura manuscrita do cliente, desenhada na tela; na Operação de Campo da empresa, ela é opcional. A descrição, as fotos e os encerramentos ficam disponíveis na ficha da OS para a empresa e funcionários autorizados; após a conclusão ficam somente para consulta. Se a OS for reaberta, os encerramentos anteriores são preservados. Alterações simultâneas são identificadas para evitar a perda de dados.

A assinatura é um desenho coletado no dispositivo e não verifica a identidade do signatário nem constitui assinatura com certificado digital. Os registros de encerramento incluem a descrição, o funcionário e a data; encerramentos antigos também podem manter causa e solução. As fotos continuam vinculadas ao atendimento atual da OS, sem cópia imutável para cada encerramento.

Ao abrir uma ordem de climatização, o telefone e o endereço do cliente são sugeridos e podem ser alterados para o atendimento. A ordem permite registrar data e horário previstos e não exige problema relatado. A previsão é informativa e não cria um agendamento na agenda.

No PostgreSQL, funcionários, sessões, atribuições, atendimentos, fotos, assinaturas e histórico ficam no banco da empresa; a resolução do código usa o registro central, sem provisionar novos bancos. As fotos aumentam o tamanho do banco e dos backups. No armazenamento JSON de desenvolvimento, os mesmos registros são isolados logicamente por empresa. Os horários de início e conclusão podem ser consultados nos eventos de mudança de status. Formulários técnicos e subdomínios ainda não estão implementados.

Na migração do JSON para PostgreSQL, funcionários, atribuições, atendimentos com fotos e histórico são preservados; sessões da equipe não são migradas e os funcionários precisam entrar novamente. A importação não restaura atribuições ou atendimentos já modificados no PostgreSQL em execuções repetidas; se os dados da equipe ou dos atendimentos no JSON mudarem após a importação, a migração informa conflito.

Agendamentos aceitam recorrência a cada 15 ou 30 dias, ou 3 ou 6 meses. A regra não tem data final; a API expande as ocorrências numa janela móvel dos próximos 2 meses e oculta da agenda as datas passadas ou além da janela, sem apagar os registros nem armazenar infinitas ocorrências.

Endpoints operacionais do portal empresarial:

- `GET /api/v1/client/dashboard`
- `GET|POST /api/v1/client/customers`
- `GET|POST /api/v1/client/financial-entries` e `PATCH /api/v1/client/financial-entries/:entryId/status`
- `GET|POST /api/v1/client/service-orders` e `PATCH /api/v1/client/service-orders/:orderId/status`
- `GET|POST /api/v1/client/appointments`
- `GET|POST /api/v1/client/inventory/items`
- `GET /api/v1/client/inventory/movements` e `POST /api/v1/client/inventory/items/:itemId/movements`

## Executar localmente

Requisitos: Node.js e npm. Execute frontend e backend em terminais separados.

### Backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Edite `backend/.env` e substitua `JWT_SECRET` por um segredo aleatório com pelo menos 32 caracteres. No PowerShell, pode gerar um com:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Crie o primeiro administrador. Por padrão, o comando gera uma senha aleatória e a mostra uma única vez no terminal:

```powershell
npm run bootstrap:admin -- admin admin@nexvg.local
```

Se quiser definir a senha inicial, informe-a temporariamente pela variável `ADMIN_INITIAL_PASSWORD` antes de executar o mesmo comando. O bootstrap não a imprime nem a salva em texto puro; ela é removida do ambiente do processo após a leitura. O limite é 72 bytes.

#### Ativar PostgreSQL e separar os bancos

Crie no PostgreSQL um usuário de aplicação dono do banco central e dos bancos empresariais, além de um usuário de provisionamento com `CREATEDB` e associação ao usuário de aplicação. O usuário de provisionamento não precisa ser superusuário:

```sql
CREATE ROLE nexvg_app LOGIN PASSWORD 'defina-uma-senha-forte';
CREATE ROLE nexvg_provisioner LOGIN CREATEDB PASSWORD 'defina-outra-senha-forte';
GRANT nexvg_app TO nexvg_provisioner;
CREATE DATABASE nexvg_control OWNER nexvg_app;
```

Configure as duas URLs no `backend/.env`, codificando caracteres especiais das senhas como URL:

```dotenv
DATABASE_URL=postgresql://nexvg_app:SENHA@127.0.0.1:5432/nexvg_control
DATABASE_PROVISIONER_URL=postgresql://nexvg_provisioner:SENHA@127.0.0.1:5432/postgres
```

Ao iniciar, a API aplica as migrações do banco central. Quando uma empresa é criada no admin, o backend provisiona `tenant_<id-da-empresa>` e aplica o esquema operacional nesse banco antes de concluir o cadastro. Se o provisionamento falhar, o cadastro não é concluído. A aplicação requer que o usuário de provisionamento consiga criar bancos pertencentes ao usuário de aplicação.

Para preservar empresas, acessos, sessões e operações existentes no JSON, pare o backend que usa o arquivo e execute a migração uma vez com as URLs configuradas:

```powershell
cd backend
npm run migrate:postgres
```

A migração é repetível, mantém o arquivo JSON original como cópia e preserva os IDs existentes. Depois de configurar as URLs, inicialize o backend normalmente; ele passará a usar PostgreSQL em vez do JSON. O comando de criação do primeiro administrador também usará o banco selecionado pela configuração.

Para criar o primeiro administrador diretamente no Railway sem executar o CLI, configure `ADMIN_INITIAL_LOGIN`, `ADMIN_INITIAL_PASSWORD` e, opcionalmente, `ADMIN_INITIAL_EMAIL` no serviço do backend. No próximo início, a API cria esse administrador somente se ainda não houver nenhum. Depois de confirmar a criação, remova essas variáveis do Railway; a conta permanece no banco e pode ser usada normalmente no portal.

Inicie a API:

```powershell
npm run dev
```

Sem `DATABASE_URL` e `DATABASE_PROVISIONER_URL`, o backend usa `backend/data/dev-store.json` em desenvolvimento. Esse arquivo é ignorado pelo Git e deve ser tratado como dado local sensível. Em produção, a API exige PostgreSQL e não inicia usando o armazenamento JSON.

Em produção, se `HOST` e `PORT` não forem definidos pelo ambiente, a API escuta em `0.0.0.0:8080`, compatível com o proxy de deploy do Railway. Em desenvolvimento, os padrões continuam sendo `127.0.0.1:3001`.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

O proxy de desenvolvimento encaminha `/api` do Vite para `http://127.0.0.1:3001`.

### Atalho na tela inicial

O frontend inclui manifests e ícones derivados do favicon. No iPhone, abra no Safari o endereço que deseja salvar, toque em **Compartilhar** e escolha **Adicionar à Tela de Início**. Para o portal administrativo, use `/admin/login`; para os clientes, use `/login`; para a equipe, use `/equipe/login`. No Android, use **Instalar app** ou **Adicionar à tela inicial** no menu do Chrome. Se um atalho antigo abrir na área errada, remova-o e crie-o novamente a partir do endereço desejado.

### Verificações

```powershell
# Em backend/
npm test
npm run build

# Em frontend/
npm run build
```

O teste `postgres.integration.test.ts` executa somente quando `NEXVG_POSTGRES_TEST_URL` e `NEXVG_POSTGRES_TEST_PROVISIONER_URL` estão definidos. Use um cluster e banco de teste dedicados: o teste cria e remove bancos empresariais temporários.

## Status do projeto

Fase atual: autenticação, gestão de empresas e fluxos operacionais funcionais localmente; adaptador PostgreSQL, migrações e provisionamento de um banco por empresa implementados. O administrador pode cadastrar cada empresa como climatização/refrigeração, loja automotiva ou clínica de estética. A interface e os cadastros adaptam os rótulos ao segmento, mantendo o mesmo backend e a separação de dados por empresa. No segmento automotivo, clientes podem ser associados aos dados do veículo, e ordens de serviço e estoque oferecem categorias automotivas. No segmento de estética, os procedimentos compartilham o fluxo de ordens de serviço existente e a interface apresenta opções de procedimentos, agenda, clientes e produtos/insumos. No primeiro acesso, o cliente deve trocar a senha provisória.

O serviço PostgreSQL e as credenciais de conexão precisam ser configurados no ambiente para ativar e validar a persistência SQL. A recuperação por e-mail depende da configuração do provedor de envio descrita acima.

---

**NEXVG HUB | Plataforma de Gestão Empresarial**
Estrutura digital para empresas.
