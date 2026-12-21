# Área do Cliente React — publicação em PROD

Versão Firebase Hosting `6b46d264c31b52ba`, rollback `f64675e4cac16276`. Fonte de DEV preservada no checkpoint privado; este recorte contém o shell original, o controlador original e os ativos exatos publicados. O app Auth nomeado usa exclusivamente o projeto PROD `ana-guimaraes` com persistência por sessão. As rotas `/area-do-cliente`, `/area-cliente`, `/minha-conta`, `/meus-pedidos` e detalhes são atendidas pelo shell React. O destino de retorno está limitado aos cardápios existentes.

A interface foi confirmada em navegador no domínio oficial: identidade visual, campos de e-mail/senha, Google, recuperação, cadastro e retorno à Matriz. O teste não enviou e-mail, SMS, pedido ou credenciais. Os callables de perfil e endereços rejeitaram acesso anônimo. O registro canônico precisa ter seus escritores protegidos e o SMS precisa de faturamento antes da vinculação de clientes legados. O checkout com conta forte permanece pendente; esta versão publica a Área original com esses recursos protegidos, e não libera a operação financeira.

A configuração original de Hosting e todos os caminhos previamente publicados foram preservados, com acréscimo exclusivo da rota de detalhes e ativos da Área. Rollback pelo Firebase à versão anterior finalizada.

Build da composição: defina DOCERIA_PROD_CHECKOUT para a árvore local PROD com dependências instaladas e execute a função buildArea(output) de source/react-coexistence/build-area.cjs. O CSS base usa source/index.css e tailwind.config.cjs. O navegador usa o SDK público Firebase de PROD via /__/firebase/init.json.
