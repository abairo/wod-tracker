# Instruções para agentes
Leia [REQUIREMENTS.md](docs/historico-de-funcionalidade/REQUIREMENTS.md), [ARCHITECTURE.md](docs/historico-de-funcionalidade/ARCHITECTURE.md) e [TASKS.md](docs/historico-de-funcionalidade/TASKS.md) antes de implementar. Consulte docs/wireframes/ para layout, não use os SVGs como interface final.

- Priorize MVP Murph; não implemente funcionalidades futuras sem solicitação.
- Código em inglês, UI pt-BR, TypeScript strict; evite any e abstrações sem uso.
- Domínio puro e testável; injete clock e repositório. Pinia apenas orquestra estado de apresentação.
- Não adicione backend, autenticação, telemetria ou dependências remotas em runtime.
- Escreva testes de regras críticas antes ou junto da implementação. Use clock falso para testes de tempo.
- Execute lint, typecheck, unit, E2E e build. Registre comandos, resultados e falhas; não alegue testes não executados.
- Marque em [TASKS.md](docs/historico-de-funcionalidade/TASKS.md) somente itens comprovados; aceite físico cabe ao usuário. Não altere requisitos silenciosamente; documente divergências.
- Preserve sessão em atualizações e erros; não apague dados sem confirmação.
- Mantenha commits pequenos e mudanças restritas ao escopo. Não faça deploy nem push sem autorização.
