# WOD Tracker

PWA offline-first para acompanhar o Murph em três etapas: corrida inicial de 1.609 m, 20 rounds de exercícios com os planos A/B e corrida final de 1.609 m. A sessão é salva no navegador e pode ser retomada após fechar ou recarregar o aplicativo. O relatório final exporta JSON e CSV.

## Desenvolvimento

Use Node.js 22 a partir da versão 22.18, ou Node.js 24 ou superior, conforme `engines` no `package.json`. Com o Node configurado pelo mise, execute:

```bash
mise exec -- npm install
mise exec -- npm run dev
```

## Verificação

```bash
mise exec -- npm run lint
mise exec -- npm run typecheck
mise exec -- npm run test
mise exec -- npx playwright install chromium
mise exec -- npm run test:e2e
mise exec -- npm run build
```

Os testes E2E sobem automaticamente um preview do build de produção. Para verificar offline manualmente, rode `npm run build` e `npm run preview`, abra o app em localhost e aguarde **Pronto offline** antes de desconectar a rede.

## Produção com Docker

### VM com Cloudflare Tunnel em Docker

O [Compose](../../compose.yaml) compila o WOD Tracker, conecta o serviço à rede compartilhada com o `cloudflared` e configura `restart: unless-stopped`. O app fica acessível ao túnel pela rede Docker, sem publicar uma porta na VM.

Se o `cloudflared` ainda usa apenas a rede padrão `bridge`, crie uma rede compartilhada e conecte o container existente. Faça isso uma vez na VM:

```bash
docker network create cloudflare
docker network connect cloudflare cloudflared
```

Na raiz do repositório na VM, execute:

```bash
docker compose up -d --build
docker compose ps
```

Se o `cloudflared` já usa outra rede Docker compartilhada, use o nome dela na variável `CLOUDFLARED_NETWORK`. Use o mesmo valor ao repetir comandos do Compose, ou salve-o em um arquivo `.env` na raiz do projeto na VM.

```bash
CLOUDFLARED_NETWORK=nome-da-rede docker compose up -d --build
```

Na rota do Cloudflare Tunnel, configure o serviço como `http://wod-tracker:8080` e abra o subdomínio em HTTPS. Se estiver migrando de um container manual chamado `wod-tracker` na mesma rede, pare o antigo antes de apontar a rota para o novo serviço.

### Teste local com Docker

Na raiz do repositório, execute:

```bash
docker build -t wod-tracker:local .
docker run --rm -p 127.0.0.1:8080:8080 wod-tracker:local
```

Abra [http://localhost:8080](http://localhost:8080). A imagem compila a aplicação com `npm ci` e serve a saída com Nginx em um usuário sem privilégios. O Docker cuida da instalação do Node no estágio de build.

Em produção, sirva o app na raiz do domínio HTTPS para que o service worker, o cache offline e a instalação da PWA funcionem. Os treinos ficam no navegador e usam a origem do app. Ao mudar o domínio, protocolo ou porta, o navegador passa a usar outro armazenamento local.

O deploy estático no Cloudflare Pages também pode usar `npm run build` com diretório de saída `dist`.

## Documentação

- [Requisitos](REQUIREMENTS.md)
- [Arquitetura](ARCHITECTURE.md)
- [Backlog, evidências e homologação](TASKS.md)
- [Wireframes das seis telas](../wireframes/overview.svg)
