# Guardas de titularidade e recibo durável — PROD

Publicação manual em 2026-12-21, com os quatro caminhos legados protegidos para que um telefone não conceda leitura ou modificação de um cadastro com proprietário canônico. O registro canônico continua fechado. A API também grava o recibo idempotente em coleção exclusiva do servidor; repetir a mesma tentativa não recria o pedido nem reaplica estoque, inclusive se o pedido tiver sido removido. As guardas financeiras bloqueiam ONLINE_NOW.

O código e os patches representam os fontes efetivamente publicados, aplicados sobre os ZIPs exatos anteriores. A árvore principal do CRM permanece preservada. Cada `*-live.json` contém revisão, geração e rollback. Os três callables e a API passaram pelos testes sintéticos novos e por chamadas inválidas sem mutação. O limite de 20 instâncias do perfil foi preservado na revisão final. Os logs antigos, arquivo de backup e .gitignore omitidos pela CLI da função de perfil continuam no ZIP anterior em custódia; não fazem parte do runtime.

Nenhum pedido comercial, cobrança, SMS ou alteração de cliente existente foi usado na validação. A proteção das coleções de identidade, recibos e auditoria financeira está em Rules 44d90a1f-1f06-4678-b4f7-3301cff9f5bf.
