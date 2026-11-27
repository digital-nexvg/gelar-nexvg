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

## Tecnologias previstas

### Frontend

- React
- Vite
- TypeScript
- React Router
- Hospedagem prevista: Vercel

### Backend e dados (etapas futuras)

- Node.js e Express
- Prisma ORM
- PostgreSQL
- Hospedagem prevista: Railway
- Cloudflare

### Ferramentas

- Git e GitHub
- Visual Studio Code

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

## Segurança e isolamento

Os seguintes pontos são requisitos de arquitetura para etapas futuras; não representam funcionalidades implementadas nesta estrutura inicial de frontend:

- Empresas não devem acessar dados umas das outras.
- A autenticação deverá ser validada pelo backend.
- O contexto da empresa deverá ser identificado no servidor.
- As permissões deverão ser verificadas em cada operação.
- As credenciais dos bancos deverão ser protegidas.
- As senhas deverão ser armazenadas utilizando hash seguro.
- Deverão ser implementados backups e testes de isolamento.

## Estrutura atual

O diretório `frontend` contém somente a estrutura inicial de navegação, layouts separados para acesso, administração NEXVG e área da empresa, além dos estilos-base responsivos. As telas internas e integrações não fazem parte desta etapa.

## Executar o frontend

Requisitos: Node.js e npm.

```powershell
cd frontend
npm install
npm run dev
```

Para validar a compilação:

```powershell
npm run build
```

## Status do projeto

Fase atual: estrutura inicial do frontend para validação. O desenvolvimento das telas internas aguardará a validação desta etapa.

---

**Gelar NexVG | NEXVG Digital Solutions**  
Estrutura digital para empresas.
