# Área do Cliente: interface de consulta, 2026-12-16

- Hosting PROD: versão `aefaee51a8fcb2ef`, release `1797433644883000`, rota `/area-do-cliente`.
- Seis arquivos novos. Os 34 caminhos anteriores conservaram seus hashes e a configuração do Hosting permaneceu igual.
- A página usa as funções e os índices de consulta já publicados. Não adiciona gravações de perfil, endereços ou vínculos. Google Login existente preservado; conta real não foi usada nas verificações.
- Página inicial, três cardápios e rota nova: HTTP 200 com os hashes esperados. API de vendas `api-00042-zoq` com 100% do tráfego. Nenhuma alteração em Functions, Rules ou Storage.
- Rollback: reativar a versão de Hosting `e60292a36774e7bc` somente se esta versão ainda estiver ativa; conferir as vitrines e a API. Não exige reversão de dados.
