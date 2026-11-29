# Contenção prioritária do Storage PROD

## Base e escopo

Candidato isolado na branch `codex/prod-storage-containment-20261129`, sobre `6b353495`. A base registra a publicação fiscal do código `1c36ce68`. O Hosting ativo foi confirmado como release `1791948493957000`, versão `36c7f92683db3946`, no projeto `ana-guimaraes`.

O único delta no CRM troca o upload direto da foto de Produto pela callable `uploadProductImage`. O formulário grava o produto pelo mesmo fluxo Firestore. A Function está em um codebase que exporta somente `uploadProductImage`, usa Firebase Auth com checagem de revogação e verifica perfil ativo, módulo Produtos e escopo de loja antes da escrita. Os arquivos de Functions e Firestore Rules da base permanecem intactos. O checkout, frete, cardápios, fiscal, FCM e Android ficam fora do delta.

O ruleset ativo do Storage `26beb963-fcb2-42f0-a4b5-187a20975770` ainda contém `allow read, write: if true`. A inspeção de metadados encontrou zero concessões públicas na política, ACL e ACL padrão do bucket. As ACLs individuais e os tokens existentes ficaram fora dessa verificação. As Rules candidatas fecham a escrita direta e a listagem e preservam o acesso individual às imagens de catálogo. A Function cria uma nova imagem em `products/{storeId}/` com precondição de inexistência do objeto. As URLs, caminhos, metadados e tokens existentes independeram desta preparação. Não houve migração ou reenvio.

## Evidências e artefatos

- Build CRA local para `ana-guimaraes` com bundle `main.dce99ec5.js`, SHA-256 `4cacc7d17df06534a07633298f05854c6c49660ad4f9ebce75b0f3095213296d`. O build tem os avisos históricos de source map e tamanho. A configuração pública no bundle corresponde à oficial do projeto.
- Os 30 artefatos gerenciados pela aplicação na versão publicada corresponderam aos hashes de Hosting da base local, usando o SHA-256 dos bytes comprimidos. A montagem mantém 25 byte a byte, incluindo cardápios, service worker, CSS, imagens e chunk anterior, e registra o novo entrypoint e os bundles necessários. Os dois caminhos reservados `/__/firebase/init.*` são tratados pela plataforma. A comparação do código-fonte no source map encontrou apenas `App.js` e o mapeamento gerado de chunk do webpack. O chunk secundário compilado contém os mesmos módulos.
- Emuladores Auth, Functions, Storage e Firestore com a cópia exata do ruleset Firestore ativo `d1500e72-dc01-4c92-b68a-6c3126603869`. Dois testes de integração aprovados. Cobrem upload autenticado, leitura da URL, criação e releitura de produto, preservação da foto legada, recusa de escrita direta, listagem anônima e leitura de arquivo privado, recusa sem autenticação ou em outra loja e concessão/revogação de Produtos para cargo legado.
- `release-artifacts/hosting/` é o pacote local. `release-artifacts/hosting-integrity.json` contém os hashes de todos os arquivos. `release-artifacts/validation/` contém o manifesto do Hosting e a fonte das Rules Firestore usadas na validação. São artefatos locais e ficaram fora do commit. A montagem é reproduzível com `node scripts/assemble-storage-containment.cjs <build-publicado-local> <manifesto-hosting>` após gerar o build candidato.
- A descoberta do Functions Emulator carregou apenas `uploadProductImage` do codebase dedicado. A sessão autenticada no Hosting publicado e as permissões efetivas da identidade da nova Function em PROD precisam ser verificadas na janela autorizada.

## Gate e ordem proposta

1. Revisar independentemente apenas este pacote e seus hashes. Se a release ativa mudou desde o inventário, repetir somente a comparação do Hosting e reconciliar o pacote. Conferir se as Rules Firestore ativas correspondem às usadas no teste.
2. Na janela explicitamente autorizada, usar o repositório PROD no caminho oficial e verificar `ana-guimaraes` antes de qualquer publicação. O arquivo `firebase.storage-containment.json` restringe o escopo a codebase `storage-containment`, Hosting `prod` e Storage. O guard local bloqueia publicação enquanto a janela não for preparada e autorizada.
3. Publicar seletivamente a callable e verificar o serviço e sua identidade. Confirmar leitura dos perfis, verificação de Auth e criação/leitura de metadados no bucket. O eventual binding `roles/run.invoker` para `allUsers` requer autorização específica no serviço Cloud Run da callable. O handler continua exigindo autenticação e autorização de Produtos.
4. Publicar o pacote Hosting, conferir o hash e validar upload com um operador autorizado e produto sintético. Aplicar as Storage Rules logo após essa verificação. Conferir Rules ativas, fotos públicas, recusa de escrita direta e o novo upload. Pedir recarga para abas administrativas abertas antes da troca.
5. Se a verificação de Hosting falhar antes da etapa de Rules, interromper a sequência. Após o fechamento da escrita, recuperar somente com um artefato CRM compatível com upload autenticado e manter as Rules restritivas. Firestore, API, fiscal, Android e gatilhos permanecem fora do manifesto.

C16 pendente. Fase 9 em 100%, Fase 10 em 93,75%, global 97,00%, Fase 13 em 0%. PROD READY NÃO. Esta preparação não executou push, deploy ou alteração remota.
