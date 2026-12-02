# Gelar NexVG

Plataforma SaaS de gestão financeira e operacional desenvolvida pela **NEXVG Digital Solutions**, especializada em empresas de climatização e refrigeração.

## Sobre o projeto

O Gelar NexVG tem como objetivo centralizar e organizar processos financeiros e operacionais de empresas de climatização e refrigeração. A plataforma seguirá o modelo SaaS multiempresa (multi-tenant), com separação entre os dados, usuários e informações de cada empresa.

A NEXVG contará com um ambiente administrativo central para gerenciar empresas, acessos e configurações da plataforma, separado da área utilizada pelas empresas clientes.

## Objetivos

- Simplificar a gestão financeira das empresas.
- Organizar processos operacionais.
- Controlar serviços e ordens de serviço.
- Facilitar o acompanhamento de receitas e despesas.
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
- Persistência temporária em arquivo JSON local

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

O diretório `frontend` contém as telas de entrada, a área administrativa e os módulos do portal da empresa. O menu **Cadastros** reúne formulários demonstrativos para clientes, lançamentos financeiros, ordens de serviço, agendamentos e estoque; esses dados operacionais ainda não são persistidos.

O diretório `backend` contém a API local de autenticação e administração de empresas. O arquivo JSON é uma persistência temporária para desenvolvimento: não é apropriado para produção, execução com múltiplos processos ou hospedagem. PostgreSQL, Prisma e hospedagem não estão configurados nesta etapa.

### API disponível (`/api/v1`)

- **Administrador:** login, renovação e encerramento de sessão; consulta da sessão; listagem e cadastro de empresas; consulta de usuários; criação de acessos adicionais; bloqueio e desbloqueio de empresas/usuários; redefinição de senha provisória.
- **Cliente:** login, renovação e encerramento de sessão; consulta da sessão e do perfil; troca obrigatória da senha provisória no primeiro acesso.

As rotas empresariais usam a empresa vinculada à sessão validada no backend. Os módulos financeiros e operacionais ainda não possuem endpoints de persistência.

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

Inicie a API:

```powershell
npm run dev
```

O backend usa `backend/data/dev-store.json` por padrão. O arquivo é ignorado pelo Git e deve ser tratado como dado local sensível.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

O proxy de desenvolvimento encaminha `/api` do Vite para `http://127.0.0.1:3001`.

### Verificações

```powershell
# Em backend/
npm test
npm run build

# Em frontend/
npm run build
```

## Status do projeto

Fase atual: autenticação e gestão de empresas funcionais localmente; módulos operacionais do portal ainda demonstrativos. As rotas administrativas e empresariais são separadas, e a empresa do cliente é obtida da sessão validada no backend. O administrador pode cadastrar empresas e acessos, consultar usuários e bloquear ou desbloquear empresas. No primeiro acesso, o cliente deve trocar a senha provisória.

O PostgreSQL/Prisma, recuperação de senha, funções operacionais persistentes, hospedagem e configuração de produção permanecem fora do escopo atual. Não use esta persistência JSON para dados reais de produção.

---

**Gelar NexVG | NEXVG Digital Solutions**  
Estrutura digital para empresas.
