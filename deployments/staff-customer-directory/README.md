# Histórico operacional de Clientes — promoção independente

Base PROD oficial db6dab1a e Hosting d617861d67fe036a, código do CRM recuperado da versão main.0f9a6eae.js.map. O histórico e o formulário de contato operacional vêm da versão DEV d3dea74d. O patch do App preserva a criação, edição e exclusão legadas na tela original e adiciona os registros operacionais reconhecidos, consulta de histórico e edição local por loja quando autorizada. A função separada não altera a API de Vendas nem cria vínculos de titularidade.

Os oito módulos do diretório são os originais de prod-customer-ui/staff-store-read no checkpoint privado; user-status-core.js vem de prod-integral-promotion/staff-real-guard. package.json e package-lock.json vêm de prod-customer-account-read/functions. source-manifest.json fixa os hashes de todo o pacote. O verificador Staff utiliza a política PROD e passa a carregar o perfil na mesma transação de edição, como em DEV.

O teste novo de ingresso passou 2/2: token revogado rejeitado antes do serviço, navegação por loja/general, e perfil de equipe revalidado na transação. O ruleset PROD d1500e72-dc01-4c92-b68a-6c3126603869 protege integrations e customProfiles. A autorização da edição operacional permanece Dono com escopo, conforme DEV; edição canônica e vínculos de clientes ficam fora deste recorte.

Em PROD, a raiz integrations/customerRegistry retornou 404, clientes count=78, customerAuthIdentities count=0, uids count=0. As duas lojas existentes são legadas, sem storeConfigVersion ou managementSchemaVersion. Esses fatos explicam a necessidade de integração adicional para Checkout V2, Área e ativação estrutural de lojas. Nenhuma escrita de dados de cliente, SMS ou cobrança feita.
