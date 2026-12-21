# Publicação Checkout V2 — pagamento a combinar

Publicado em 2026-12-21. Base PROD GitHub `58114114`. Este pacote mantém a composição seletiva da API e cardápios efetivamente servidos, com patches sobre os artefatos de produção anteriores. O código acumulado na árvore principal foi preservado.

- API anterior `api-00047-zin`; revisão ativa `api-00050-guw`, geração `1797820812923054`, SHA256 do ZIP `f6ddec8c18461d3961f692935d5e9eb5155e595eb3af46fe89c6c31225525652`.
- Hosting `f64675e4cac16276`, rollback `c61e065918e79a27`, os cinco caminhos modificados conferidos no domínio oficial.
- `AGREED_LATER` usa contexto de comprador original e recibo transacional idempotente. `ONLINE_NOW` está bloqueado até homologação financeira. Modalidades legadas mantidas. Nenhum pedido real, cobrança ou SMS utilizado na validação.
- Callables originais de perfil e endereços adicionados ao codebase customer-area-read; autenticação e vínculo são condições de acesso. A criação de vínculo depende do registro canônico pronto.
- Teste sintético da transação inclui replay, estoque, conflito, proteção de dono e modalidade legada. Arquivo do teste requer a composição local da API em `api/firebase/functions`.
