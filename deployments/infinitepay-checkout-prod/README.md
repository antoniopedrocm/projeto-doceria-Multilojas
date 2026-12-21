# Serviço de checkout InfinitePay PROD

Seis Functions manuais publicadas com a identidade checkout-payments e permissões de Auth e Firestore mínimas já existentes, acesso de leitura limitado aos dois Secrets de credenciais. Nenhuma permissão de gravação de Secret. O pacote publicado foi conferido byte a byte, e os seis descritores correspondem à mesma fonte.

O serviço reutiliza a conciliação DEV, com credencial vinculada à versão numérica da loja. As tentativas têm uso único, prazo no provedor e taxa de 1x assumida pela loja. O webhook é apenas sinal; a confirmação verifica a tupla e o valor com a InfinitePay. Reservas cujo despacho pode ter sido aceito não são liberadas por falta de callback. O teste focal no emulador confirmou a conciliação de captura tardia com estoque ainda reservado, emissão idempotente e prova nominal isolada.

A admissão comercial exige documento de aprovação do ambiente, credencial validada, prova financeira por loja, configuração HTTPS, política de taxa e consentimento de compartilhamento bilateral. O documento READY não foi criado. Os endpoints de homologação isolam a vaga nominal da operação comercial; exigem Dono autenticado e janela autorizada. Nenhuma vaga real foi aberta, nenhum pagamento e nenhum pedido comercial foi executado pelo agente. As chamadas inválidas foram rejeitadas na publicação.

A integração do carrinho e reserva na API existente está em andamento. Este serviço não altera as funções atuais de vendas nem ativa o checkbox do CRM. A publicação de pedidos online depende de homologação financeira e de guardas de estoque, frete, regras e notificação já coordenadas.
