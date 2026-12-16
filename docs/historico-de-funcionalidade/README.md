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

Os testes E2E sobem automaticamente um preview do build de produção. Para verificar offline manualmente, rode `npm run build` e `npm run preview`, abra o app em localhost e aguarde **Pronto offline** antes de desconectar a rede. A instalação em outros dispositivos usa HTTPS. O deploy estático proposto usa Cloudflare Pages com comando `npm run build` e diretório de saída `dist`.

## Documentação

- [Requisitos](REQUIREMENTS.md)
- [Arquitetura](ARCHITECTURE.md)
- [Backlog, evidências e homologação](TASKS.md)
- [Wireframes das seis telas](../wireframes/overview.svg)
