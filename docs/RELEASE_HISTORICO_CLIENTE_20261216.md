# Publicação seletiva: histórico da Área do Cliente

Em 16/12/2026, foram publicados somente customerOrders e customerOrderDetail, junto das três adições de índice de histórico já descritas em firestore.indexes.json. A função customerAccount preexistente foi preservada. O checkout, a API de vendas, o Hosting, as regras e o Storage não foram publicados nesta janela. Os artefatos da composição e os recibos completos ficam no repositório privado de trabalho.

A reversão desta etapa retira somente as duas funções adicionadas. A reversão dos índices é separada e só é feita após retirar os consumidores.
